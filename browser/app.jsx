import React, {useState, useEffect, useRef, useCallback} from 'react';
import 'lif-kernel/node_env';
process.env.BCOIN_WORKER_FILE = import.meta.resolve('../lib/workers/worker.js');
process.argv = ['lif-coin'];
import fs from "./fs.js";
import {load_progress} from 'lif-kernel/load_progress';
import {connect} from 'net';

// Log
const MAX_LOG = 500;
let log_lines = [];
let log_listener;

function log_add(line){
  log_lines.push(line);
  if (log_lines.length>MAX_LOG)
    log_lines = log_lines.slice(-MAX_LOG);
  log_listener?.();
}

import Logger from 'blgr';
function make_logger(){
  let logger = new Logger({level: 'debug', console: true});
  logger.writeConsole = function(level, module, args){
    let name = Logger.levelsByVal[level];
    let msg = this.fmt(args, false);
    let prefix = module ? `[${name}] (${module}) ` : `[${name}] `;
    log_add(prefix+msg);
  };
  logger.warn = logger.warning;
  return logger;
}
let g_logger = make_logger();
let con = g_logger;

window.onunhandledrejection = function(event){
  con.error('unhandled rejection: '+event.reason);
  throw event.reason;
};

// Node
let node_ref = null;
let node_mod = null;

async function start_node(coin){
  con.log('Loading...');
  let lp = load_progress();
  let mod;
  try {
    mod = coin=='btc'
      ? await import('../bin/btc_node.js')
      : await import('../bin/lif_node.js');
  } catch(e){
    con.error('load failed: '+e);
    throw e;
  } finally {
    lp.remove();
  }
  con.log('Running');
  // electrum is served on lifnet by default
  let argv = ['node', coin+'_node.js'];
  // the address the user set. none: the default donation address
  let addr = localStorage.getItem(addr_key(coin));
  if (addr)
    argv.push('--address', addr);
  mine_total_load(coin);
  node_mod = mod;
  await mod.main(argv, {logger: g_logger, createSocket: connect});
  node_ref = mod.get_node?.();
}

// Stops the running node. Another one can be started after it, of any coin.
async function stop_node(){
  let mod = node_mod;
  node_ref = node_mod = null;
  await mod.stop();
  con.log('Stopped');
}

// Block building: the address that earns the share of this node, and the
// all time counters. Kept in localStorage, per coin.
const addr_key = coin=>'lif_coin_mine_address_'+coin;
const total_key = coin=>'lif_coin_mine_total_'+coin;
let mine_total_base, mine_total_saved;

function mine_total_read(coin){
  let s = localStorage.getItem(total_key(coin));
  return s ? JSON.parse(s) : {offers: 0, wins: 0, earned: 0};
}

function mine_total_load(coin){
  mine_total_saved = localStorage.getItem(total_key(coin));
  mine_total_base = mine_total_read(coin);
}

// all time: what was saved before this start, plus since this start (st)
function mine_total_update(coin, st){
  let b = mine_total_base;
  let total = {offers: b.offers+st.offers, wins: b.wins+st.wins,
    earned: b.earned+st.earned};
  let s = JSON.stringify(total);
  if (s!=mine_total_saved){
    localStorage.setItem(total_key(coin), s);
    mine_total_saved = s;
  }
  return total;
}

// High level stats of the running node. undefined until the node is up.
// best: the highest block height the connected peers reported
function node_stats(){
  let node = node_ref;
  if (!node?.chain?.tip)
    return;
  // peers: those that finished their handshake, as node.synced_tip counts
  let best = 0, peers = 0;
  for (let peer = node.pool.peers.head(); peer; peer = peer.next){
    if (!peer.handshake)
      continue;
    peers++;
    best = Math.max(best, peer.height, peer.bestHeight);
  }
  return {height: node.chain.height, synced_tip: node.synced_tip, best,
    tip_time: node.chain.tip.time, peers,
    mempool: node.mempool ? node.mempool.map.size : 0,
    electrum: node.http.electrum_stats_get(),
    mine: {...node.http.mine_stats,
      address: node.http.mine_address_get()}};
}

let num = n=>n.toLocaleString('en-US');

// a duration in seconds: '45 sec', '3 min', '2 h', '5 d'
function duration_text(sec){
  sec = Math.max(0, Math.floor(sec));
  if (sec<60)
    return sec+' sec';
  if (sec<60*60)
    return Math.floor(sec/60)+' min';
  if (sec<24*60*60)
    return Math.floor(sec/60/60)+' h';
  return Math.floor(sec/24/60/60)+' d';
}

// 1: the easiest (bits 1d00ffff). 2: twice as hard. 148.20 T
function difficulty_text(d){
  let units = ['', 'K', 'M', 'G', 'T', 'P', 'E', 'Z', 'Y'];
  let i = 0;
  for (; d>=1000 && i<units.length-1; i++)
    d /= 1000;
  return i ? d.toFixed(2)+' '+units[i] : ''+Number(d.toPrecision(4));
}

function hashrate_text(hps){
  let units = ['H/s', 'kH/s', 'MH/s', 'GH/s', 'TH/s', 'PH/s', 'EH/s'];
  let i = 0;
  for (; hps>=1000 && i<units.length-1; i++)
    hps /= 1000;
  return hps.toFixed(i ? 2 : 0)+' '+units[i];
}

function stats_text(stats){
  // synced_tip: of the node (FullNode.synced_tip_update()). its also what
  // decides if electrum is served.
  let status = 'Synced';
  if (!stats.synced_tip){
    status = 'Syncing';
    if (stats.best>stats.height){
      status += ' '+Math.floor(100*stats.height/stats.best)+'% of '
        +num(stats.best);
    }
  }
  return 'Block height '+num(stats.height)
    +' ('+duration_text(Date.now()/1000-stats.tip_time)+' ago)'
    +' | '+status+' | Peers '+stats.peers+' | Mempool '
    +num(stats.mempool)+' TX'+(stats.mempool==1 ? '' : 's');
}

let plural = (n, name)=>num(n)+' '+name+(n==1 ? '' : 's');

function electrum_text(st){
  if (!st.online)
    return 'Electrum server: offline';
  return 'Electrum server: '+plural(st.conns, 'connection')+' | '
    +plural(st.subs, 'subscription')+' | '
    +plural(st.requests, 'request')+' served';
}

// an amount in satoshi: '12.5 LIF'
function coins_text(sat, coin){
  return Number((sat/1e8).toFixed(8))+' '+(coin=='btc' ? 'BTC' : 'LIF');
}

// st: since this start, total: all time
function mine_text(st, total, coin){
  return 'Block building: '+plural(st.offers, 'offer')+' given | '
    +plural(st.wins, 'block')+' won | Earned '+coins_text(st.earned, coin)
    +' (all time: '+plural(total.wins, 'block')+', '
    +coins_text(total.earned, coin)+')';
}

// More stats of the running node: [[name, value]]
async function node_info(){
  let node = node_ref;
  if (!node?.rpc || !node.chain?.tip)
    return;
  let call = method=>node.rpc.execute({method, params: []});
  let net = await call('getnetworkinfo');
  let mining = await call('getmininginfo');
  let mempool = await call('getmempoolinfo');
  return [
    ['Network', node.network.type],
    ['Version', net.version],
    ['Uptime', duration_text(node.uptime())],
    ['Difficulty', difficulty_text(mining.difficulty)],
    ['Network hashrate', hashrate_text(mining.networkhashps)],
    ['Mempool size', num(mempool.bytes)+' bytes'],
    ['Min fee rate', mempool.mempoolminfee+' per kB'],
  ];
}

// URL
function url_coin(){
  let path = location.pathname;
  if (path=='/btc')
    return 'btc';
  return 'lif';
}

function url_screen(){
  if (location.pathname=='/options')
    return 'options';
  return 'main';
}

function url_auto(){
  return location.search=='?start';
}

function set_url(path, replace){
  if (location.pathname+location.search==path)
    return;
  if (replace)
    history.replaceState(null, '', path);
  else
    history.pushState(null, '', path);
}

// RPC
async function rpc_exec(cmd_text){
  if (!node_ref?.rpc)
    return {error: 'node not running'};
  let argv = cmd_text.trim().split(/\s+/);
  let method = argv.shift();
  let params = argv.map(arg=>{
    try { return JSON.parse(arg); }
    catch(e){ return arg; }
  });
  return await node_ref.rpc.execute({method, params});
}

let link_style = {marginRight: 20};
const Links = ()=><div style={{margin: '10px 0'}}>
  <a href="https://wallet.pub.site/?mine" target="_blank" rel="noopener"
    style={link_style}>Mine coins</a>
  <a href="https://explorer.pub.site" target="_blank" rel="noopener"
    style={link_style}>Block Explorer</a>
  <a href="https://whois.pub.site" target="_blank" rel="noopener"
    style={link_style}>WHOIS</a>
  <a href="https://wallet.pub.site" target="_blank" rel="noopener"
    style={link_style}>Bright Wallet</a>
  <a href="https://bluewallet.pub.site" target="_blank" rel="noopener"
    style={link_style}>BlueWallet</a>
</div>;

// A popup over 90% of the screen: how to get an address of your own, and
// where to enter it. Closed by the X, or by a click outside the box.
// async on_save(address): throws on an address that is not valid.
const AddressPopup = ({coin, address, on_save, on_close})=>{
  let [val, setVal] = useState(address||'');
  let [err, setErr] = useState('');
  let name = coin=='btc' ? 'Bitcoin' : 'Lifcoin';
  let prefix = coin=='btc' ? 'bc1' : 'lif1';
  let submit = async e=>{
    e.preventDefault();
    try {
      await on_save(val.trim());
    } catch(e){
      setErr(''+(e.message||e));
    }
  };
  return (<div onClick={on_close} style={{position: 'fixed', top: 0,
    left: 0, width: '100vw', height: '100vh', zIndex: 10,
    background: 'rgba(0, 0, 0, 0.5)'}}>
    <div onClick={e=>e.stopPropagation()} style={{position: 'relative',
      width: '90vw', height: '90vh', margin: '5vh auto', padding: 30,
      boxSizing: 'border-box', overflow: 'auto', background: '#fff',
      color: '#000', border: '1px solid #999', fontSize: '1.2em'}}>
      <button onClick={on_close} title="Close" style={{position: 'absolute',
        top: 10, right: 10, fontSize: '1.2em'}}>X</button>
      <h2>Your own {name} address</h2>
      <p>This node builds blocks for miners. When a miner wins a block, 10%
        of the block reward is paid to the address of this node. Enter an
        address of your own, to earn it.</p>
      <ol style={{lineHeight: 2}}>
        <li><a href="https://wallet.pub.site" target="_blank"
          rel="noopener"><button type="button">Open Bright Wallet</button>
          </a></li>
        <li>Create a {name} wallet there.</li>
        <li>Click <b>Receive</b>, and then <b>Copy</b> on the address.</li>
        <li>Paste the address here, and click <b>Save</b>.</li>
      </ol>
      <form onSubmit={submit}>
        <input type="text" value={val} autoFocus
          onChange={e=>setVal(e.target.value)}
          placeholder={prefix+'...'}
          style={{width: '100%', boxSizing: 'border-box', padding: 12,
            fontFamily: 'monospace', fontSize: '1.3em'}} />
        {err && <div style={{color: 'red', marginTop: 10}}>{err}</div>}
        <button type="submit" style={{marginTop: 20, fontSize: '1.2em',
          padding: '6px 20px'}}>Save</button>
      </form>
    </div>
  </div>);
};

// The lines of the node: chain, electrum server, block building, earning
// address, and more stats (info). Shown also while the node is stopped
// (stats is null), so the address can be set before a start.
const Stats = ({stats, info, coin, running, busy, on_address})=>{
  let own = localStorage.getItem(addr_key(coin));
  let mine = stats ? stats.mine : {offers: 0, wins: 0, earned: 0};
  let total = stats ? mine_total_update(coin, mine) : mine_total_read(coin);
  let address = stats ? mine.address+(own ? '' : ' (default)')
    : own||'the default donation address';
  return (<div style={{margin: '10px 0', lineHeight: 1.6}}>
    <div>{stats ? stats_text(stats)
      : running ? 'Node: starting...' : 'Node: stopped'}</div>
    <div>{electrum_text(stats ? stats.electrum : {online: false})}</div>
    <div>{mine_text(mine, total, coin)}</div>
    <div>Earning address: {address}
      <button onClick={on_address} disabled={busy}
        style={{marginLeft: 10}}>
        {own ? 'Edit' : 'Set your own address'}</button>
    </div>
    {info && <div>
      {info.map(([name, val])=>name+' '+val).join(' | ')}</div>}
  </div>);
};

// throws on an address that is not valid. Used while no node runs: a
// running node checks it by itself (mine_address_set()).
async function address_check(coin, addr){
  let prefix = coin=='btc' ? 'bc1' : 'lif1';
  if (!addr.startsWith(prefix))
    throw Error('the address must start with '+prefix);
  let {default: Address} = await import('../lib/primitives/address.js');
  try {
    Address.fromString(addr, coin=='btc' ? 'main' : 'lifmain');
  } catch(e){
    throw Error('not a valid address');
  }
}

// App
const App = ()=>{
  let [coin, setCoin] = useState(url_coin);
  let [running, setRunning] = useState(false);
  // a start or a stop is on its way
  let [busy, setBusy] = useState(false);
  let [screen, setScreen] = useState(url_screen);
  let [logText, setLogText] = useState('');
  let [rpcCmd, setRpcCmd] = useState('');
  let [rpcResult, setRpcResult] = useState('');
  let logRef = useRef(null);
  let [stats, setStats] = useState(null);
  let [addrPopup, setAddrPopup] = useState(false);

  // node stats, once a second while running
  useEffect(()=>{
    if (!running)
      return;
    let iv = setInterval(()=>{
      setStats(node_stats()||null);
    }, 1000);
    return ()=>clearInterval(iv);
  }, [running]);

  // more stats, every 2 seconds while running
  let [info, setInfo] = useState(null);
  useEffect(()=>{
    if (!running){
      setInfo(null);
      return;
    }
    let update = async()=>{
      try {
        setInfo(await node_info());
      } catch(e){
        con.error('node info failed: '+e);
      }
    };
    update();
    let iv = setInterval(update, 2000);
    return ()=>clearInterval(iv);
  }, [running]);

  // sync log_lines to state
  useEffect(()=>{
    log_listener = ()=>setLogText(log_lines.join('\n'));
    return ()=>{ log_listener = null; };
  }, []);

  // auto scroll log
  useEffect(()=>{
    let el = logRef.current;
    if (el)
      el.scrollTop = el.scrollHeight;
  }, [logText]);

  // handle popstate
  useEffect(()=>{
    let on_pop = ()=>{
      let path = location.pathname;
      if (path=='/options')
        setScreen('options');
      else {
        setScreen('main');
        if (!running)
          setCoin(url_coin());
      }
    };
    window.addEventListener('popstate', on_pop);
    return ()=>window.removeEventListener('popstate', on_pop);
  }, [running]);

  // auto-start on ?start
  let started = useRef(false);
  useEffect(()=>{
    if (started.current)
      return;
    if (url_auto()){
      started.current = true;
      do_start(coin);
    }
  }, []);

  let do_start = useCallback(async(c)=>{
    if (running || busy)
      return;
    setBusy(true);
    setRunning(true);
    set_url('/'+c+'?start', true);
    try {
      await start_node(c);
    } catch(e){
      con.error(e);
      setRunning(false);
    }
    setBusy(false);
  }, [running, busy]);

  // stops the node, with no reload of the page
  let do_stop = useCallback(async()=>{
    if (!running || busy)
      return;
    setBusy(true);
    try {
      await stop_node();
    } catch(e){
      con.error('stop failed: '+e);
    }
    setStats(null);
    setAddrPopup(false);
    setRunning(false);
    set_url('/'+coin, true);
    setBusy(false);
  }, [running, busy, coin]);

  // running: stops the node of the other coin, and starts this one
  let select_coin = useCallback(async(c)=>{
    if (busy || c==coin)
      return;
    if (!running){
      setCoin(c);
      set_url('/'+c);
      return;
    }
    setBusy(true);
    try {
      await stop_node();
      setStats(null);
      setAddrPopup(false);
      setCoin(c);
      set_url('/'+c+'?start', true);
      await start_node(c);
    } catch(e){
      con.error(e);
      setRunning(false);
    }
    setBusy(false);
  }, [running, busy, coin]);

  let go_options = useCallback(()=>{
    setScreen('options');
    set_url('/options');
  }, []);

  let go_back = useCallback(()=>{
    setScreen('main');
    let path = '/'+coin;
    if (running)
      path += '?start';
    set_url(path);
  }, [coin, running]);

  let do_rpc = useCallback(async(e)=>{
    e.preventDefault();
    if (!rpcCmd.trim())
      return;
    setRpcResult('running...');
    try {
      let result = await rpc_exec(rpcCmd);
      setRpcResult(JSON.stringify(result, null, 2));
    } catch(e){
      setRpcResult('Error: '+(e.message||e));
    }
  }, [rpcCmd]);

  // throws on an address that is not valid. no node running: its used at
  // the next start.
  let address_save = useCallback(async addr=>{
    if (node_ref)
      node_ref.http.mine_address_set(addr);
    else
      await address_check(coin, addr);
    localStorage.setItem(addr_key(coin), addr);
    setStats(node_stats()||null);
    setAddrPopup(false);
  }, [coin]);

  if (screen=='options')
    return (<div style={{padding: 20, fontFamily: 'monospace'}}>
      <h2>Run RPC Commands</h2>
      <button onClick={go_back}>&larr; Back</button>
      <div style={{marginTop: 20}}>
        <form onSubmit={do_rpc}>
          <input type="text" value={rpcCmd}
            onChange={e=>setRpcCmd(e.target.value)}
            placeholder="RPC command (e.g. getblockchaininfo)"
            style={{width: '60%', fontFamily: 'monospace', padding: 4}} />
          <button type="submit" style={{marginLeft: 8}}>Run</button>
        </form>
        {rpcResult && <pre style={{
          marginTop: 10, padding: 10, border: '1px solid #ccc',
          maxHeight: 400, overflow: 'auto', whiteSpace: 'pre-wrap',
        }}>{rpcResult}</pre>}
      </div>
    </div>);

  return (<div style={{padding: 20, fontFamily: 'monospace'}}>
    <h1 style={{fontSize: '2em', margin: '10px 0'}}>
      <a href="https://github.com/lif-zone/lif-coin" title="GitHub"
        style={{float: 'right'}}>
        <img style={{height: '1.2em', verticalAlign: 'middle'}}
          src="/.lif/git/github.com/primer/octicons/icons/mark-github-24.svg"
        />
      </a>
      <img src="/.lif/npm/lif-kernel/lif.svg" style={{height: '1.2em',
        verticalAlign: 'middle', marginRight: 8}} />
      Lifcoin, the browser full node</h1>
    <Links />
    <div style={{margin: '10px 0'}}>
      <label style={{marginRight: 20, cursor: 'pointer'}}>
        <input type="radio" name="coin" value="lif"
          checked={coin=='lif'}
          onChange={()=>select_coin('lif')} />
        {' '}Lifcoin
      </label>
      <label style={{marginRight: 20, cursor: 'pointer'}}>
        <input type="radio" name="coin" value="btc"
          checked={coin=='btc'}
          onChange={()=>select_coin('btc')} />
        {' '}Bitcoin
      </label>
      {running
        ? <><button onClick={do_stop} disabled={busy}>
            ⏹ Stop {coin=='btc' ? 'Bitcoin' : 'Lifcoin'} Full Node</button>
          <span style={{marginLeft: 10, color: 'green'}}>Running...</span></>
        : <button onClick={()=>do_start(coin)} disabled={busy}>
          ▶ Start {coin=='btc' ? 'Bitcoin' : 'Lifcoin'} Full Node</button>}
    </div>
    <Stats stats={stats} info={info} coin={coin} running={running}
      busy={busy} on_address={()=>setAddrPopup(true)} />
    <div style={{margin: '10px 0'}}>
      <button onClick={go_options} disabled={!stats}>
        Run RPC commands</button>
    </div>
    {addrPopup && <AddressPopup coin={coin}
      address={localStorage.getItem(addr_key(coin))}
      on_save={address_save} on_close={()=>setAddrPopup(false)} />}
    <textarea ref={logRef} readOnly value={logText}
      style={{
        width: '100%', height: '70vh', fontFamily: 'monospace',
        fontSize: '0.85em', padding: 5, border: '1px solid #999',
        whiteSpace: 'pre', resize: 'vertical', boxSizing: 'border-box',
      }} />
  </div>);
};

export default App;
