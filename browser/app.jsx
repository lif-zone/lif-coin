import React, {useState, useEffect, useRef, useCallback} from 'react';
import './node_env.js';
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
  // lifcoin serves electrum on lifnet
  let argv = ['node', coin+'_node.js'];
  if (coin=='lif')
    argv.push('--lifnet');
  await mod.main(argv, {logger: g_logger, createSocket: connect});
  node_ref = mod.get_node?.();
}

// High level stats of the running node. undefined until the node is up.
// best: the highest block height the connected peers reported
function node_stats(){
  let node = node_ref;
  if (!node?.chain?.tip)
    return;
  let best = 0;
  for (let peer = node.pool.peers.head(); peer; peer = peer.next)
    best = Math.max(best, peer.height, peer.bestHeight);
  return {height: node.chain.height, synced: node.chain.synced, best,
    tip_time: node.chain.tip.time, peers: node.pool.peers.size(),
    mempool: node.mempool ? node.mempool.map.size : 0};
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

function difficulty_text(d){
  return d>=1000 ? num(Math.round(d)) : ''+Number(d.toPrecision(4));
}

function hashrate_text(hps){
  let units = ['H/s', 'kH/s', 'MH/s', 'GH/s', 'TH/s', 'PH/s', 'EH/s'];
  let i = 0;
  for (; hps>=1000 && i<units.length-1; i++)
    hps /= 1000;
  return hps.toFixed(i ? 2 : 0)+' '+units[i];
}

function stats_text(stats){
  // chain.synced alone is not enough: it is set as soon as the tip is
  // younger than network.block.maxTipAge (30 days on lifmain), which is long
  // before the last block. So the peers must also have no higher block.
  let status = 'Synced';
  if (!stats.synced || stats.best>stats.height){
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

// More stats of the running node, for the Options screen: [[name, value]]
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

// App
const App = ()=>{
  let [coin, setCoin] = useState(url_coin);
  let [running, setRunning] = useState(false);
  let [screen, setScreen] = useState(url_screen);
  let [logText, setLogText] = useState('');
  let [rpcCmd, setRpcCmd] = useState('');
  let [rpcResult, setRpcResult] = useState('');
  let logRef = useRef(null);
  let [stats, setStats] = useState('');

  // node stats, once a second while running
  useEffect(()=>{
    if (!running)
      return;
    let iv = setInterval(()=>{
      let st = node_stats();
      setStats(st ? stats_text(st) : '');
    }, 1000);
    return ()=>clearInterval(iv);
  }, [running]);

  // more stats, in the Options screen
  let [info, setInfo] = useState(null);
  useEffect(()=>{
    if (!running || screen!='options')
      return;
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
  }, [running, screen]);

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
    if (running)
      return;
    setRunning(true);
    set_url('/'+c+'?start', true);
    try {
      await start_node(c);
    } catch(e){
      con.error(e);
      setRunning(false);
    }
  }, [running]);

  let do_stop = useCallback(()=>{
    location.href = '/'+coin;
  }, [coin]);

  let select_coin = useCallback((c)=>{
    setCoin(c);
    if (running)
      location.href = '/'+c;
    else
      set_url('/'+c);
  }, [running, coin]);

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

  if (screen=='options')
    return (<div style={{padding: 20, fontFamily: 'monospace'}}>
      <h2>Options</h2>
      <button onClick={go_back}>&larr; Back</button>
      {stats && <div style={{marginTop: 20}}>{stats}</div>}
      {info && <table style={{marginTop: 10}}><tbody>
        {info.map(([name, val])=><tr key={name}>
          <td style={{paddingRight: 20}}>{name}</td><td>{val}</td>
        </tr>)}
      </tbody></table>}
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
    <div style={{margin: '10px 0'}}>
      <label style={{marginRight: 20, cursor: 'pointer'}}>
        <input type="radio" name="coin" value="lif"
          checked={coin=='lif'}
          onChange={()=>select_coin('lif')} />
        {' '}Lifcoin
      </label>
      <label style={{cursor: 'pointer'}}>
        <input type="radio" name="coin" value="btc"
          checked={coin=='btc'}
          onChange={()=>select_coin('btc')} />
        {' '}Bitcoin
      </label>
    </div>
    <div style={{margin: '10px 0'}}>
      {running
        ? <><button onClick={do_stop}>Stop</button>
          <span style={{marginLeft: 10, color: 'green'}}>Running...</span></>
        : <button onClick={()=>do_start(coin)}>Start</button>}
      {running && <button onClick={go_options}
        style={{marginLeft: 10}}>Options</button>}
    </div>
    {running && stats && <div style={{margin: '10px 0'}}>{stats}</div>}
    <textarea ref={logRef} readOnly value={logText}
      style={{
        width: '100%', height: '70vh', fontFamily: 'monospace',
        fontSize: '0.85em', padding: 5, border: '1px solid #999',
        whiteSpace: 'pre', resize: 'vertical', boxSizing: 'border-box',
      }} />
  </div>);
};

export default App;
