#!/usr/bin/env node
'use strict';
process.title = 'lif_node';
import '../browser/browser_env.js';
import Network from '../lib/protocol/network.js';
Network.set('lifmain');
import FullNode from '../lib/node/fullnode.js';
import Address from '../lib/primitives/address.js';
import {ewait} from 'lif-kernel/util';
import assert from 'bsert';
import {readFileSync} from 'fs';

let dna = 'DNAINDIVIDUALTRANSPARENTEFFECTIVEIMMEDIATEAUTONOMOUSINCREMENTALRESPONSIBLEACTIONTRUTHFUL';
// test address: all all all all all all all all all all all all
let test_address = 'lif1qt59xsv4dwu2pwqkyxxcwrc3atlwwcjajhzhvze';
let default_address = 'lif1qpxrahj5ca4dwhk3jt9hlrlmudzn4anj287mjr4';
let mine_address;

process.on('unhandledRejection', (err, promise)=>{
  console.error(err);
  throw err;
});
process.on('SIGINT', async()=>{
  await node.close();
});

async function Ewait(e, name){
  let wait = ewait();
  e.once(name, a=>wait.return(a));
  return await wait;
}
async function wait_for_sync_full(){
  console.log('waiting for full');
  console.log(node.chain.isFull());
  let ret = await Ewait(node, 'full');
  console.log('got full');
}
let node;
async function start(opt={}){
  // the network is global (the pow hash, consensus constants): another
  // coin may have run before in this process (the browser page)
  Network.set('lifmain');
  console.log(`Mining address: ${mine_address}`);
  node = new FullNode({
    network: 'lifmain', // 'main' for BTC
    file: false,
    argv: [],
    env: true,
    logFile: true,
    logConsole: true,
    logLevel: 'info',
    memory: false,
    workers: true,
    listen: true,
    prefix: '~/lif.store',
    coinbaseFlags: 'mined by lif-coin',
    'index-tx': true,
    'index-address': true,
    'index-addrsh': true,
    lif_kv_idx: true,
    'reject-absurd-fees': false,
    cors: true,
    'coinbase-address': [mine_address],
    'persistent-mempool': true,
    'require-standard': false,
    incoming_sync: true,
    // serve the mempool to a peer that asks for it (the 'mempool' message),
    // so a new node gets the txs that wait since before it was connected
    bip37: true,
    assist_before_sync: true,
    ...opt,
  });
  await node.ensure();
  await node.open({addr_rescan: false});
  await node.connect();
  await node.startSync();
  if (0) await wait_for_sync_full();
}

function exit(err){
  console.error(err);
  process.exit(1);
}
function usage(code=1){
  console.log('lif-coin [OPTS]');
  console.log('');
  console.log('--address ADDRESS: the mining address to get 10% of block reward');
  console.log('--address-test: mnemonic all all all all all all all all all all all all');
  console.log('--address-default: default donation address');
  console.log('--address-file FILE: json file: field: mine_address');
  console.log('--no-lifnet: do not serve the node on lifnet');
  console.log('--publish-no-sync: serve on lifnet also when not synced');
  console.log('--single: this node is probably the only one on its network:');
  console.log('  its synced also without a peer');
  process.exit(code);
}
export function get_node(){ return node; }
// Stops the node. main() can be called again after it, also of the other
// coin (bin/lif_node.js, bin/btc_node.js): one node at a time.
export async function stop(){
  let _node = node;
  node = null;
  await _node.close();
}
export async function main(argv, opt){
  argv ||= process.argv;
  let i = 2;
  let lifnet_on = true, single, publish_no_sync;
  mine_address = null;
  for (; i<argv.length;){
    let a = argv[i++];
    if (a=='--help' || a=='-h')
      return usage(0);
    if (a=='--address'){
      let address = argv[i++];
      if (!address)
        return exit('no address');
      let addr = new Address(address);
      if (!addr)
        exit('invalid addr');
      mine_address = address;
    } else if (a=='--address-default')
      mine_address = default_address;
    else if (a=='--address-test')
      mine_address = test_address;
    else if (a=='--address-file')
      mine_address = JSON.parse(readFileSync(argv[i++], 'utf8')).mine_address;
    else if (a=='--no-lifnet')
      lifnet_on = false;
    else if (a=='--single')
      single = true;
    else if (a=='--publish-no-sync')
      publish_no_sync = true;
    else
      return usage();
  }
  if (argv.length!=i)
    return usage();
  mine_address ||= default_address;
  await start({...opt, single, publish_no_sync});
  // on lifnet: electrum, blockstream and lif_kv, served while the node is
  // synced (node.synced_tip), or always with --publish-no-sync
  if (lifnet_on){
    let {lifnet} = await import('lif-kernel/lifnet');
    node.http.lifnet_serve(lifnet);
  }
}
if (!process.browser)
  main();

