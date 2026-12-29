# [Lifcoin](https://fullnode.pub.site) - Bitcoin & Lifcoin Full Node and Electrum Server

### Runs in the [Browser](https://fullnode.pub.site) and in [Node.js](#in-nodejs)

[<img src="browser/screenshot.png" width="100%">](https://fullnode.pub.site)

[![lint](https://github.com/lif-zone/lif-coin/actions/workflows/lint.yml/badge.svg)](https://github.com/lif-zone/lif-coin/actions/workflows/lint.yml)
[![test](https://github.com/lif-zone/lif-coin/actions/workflows/test.yml/badge.svg)](https://github.com/lif-zone/lif-coin/actions/workflows/test.yml)

**lif-coin** is a full node for Bitcoin and for Lifcoin, written in
JavaScript. The same code runs in Node.js and in a browser tab: it connects
to peers, downloads and verifies the blockchain, and keeps it (on disk in
Node.js, in IndexedDB in the browser).

It is also an Electrum server, so a wallet can use your own node instead of
someone else's server.

It is based on [bcoin][bcoin], and adds what bcoin was missing, Taproot
among others ([see below](#what-it-adds-to-bcoin)).

## Run it

### In the browser, by URL

Open [fullnode.pub.site](https://fullnode.pub.site), choose **Lifcoin** or
**Bitcoin**, and press **Start**. Nothing to install.

- [Full Lifcoin Node](https://fullnode.pub.site/?lif): Run a Full Lifcoin
  Node in the browser
- [Full Bitcoin Node](https://fullnode.pub.site/?btc): Run a Full Bitcoin
  Node in the browser
- [Mine coins](https://wallet.pub.site/mine): Mine and earn Lifcoin in
  your browser
- [Bright Wallet](https://wallet.pub.site): Open Bright Wallet in your browser
- [BlueWallet](https://bluewallet.pub.site): Open BlueWallet in your browser
- [WHOIS](https://whois.pub.site): See who holds a domain name, or get a
  free one

### In the browser, from your own machine

```
git clone https://github.com/lif-zone/lif-coin
cd lif-coin
npx lif-serve
```

Then open http://localhost:3000 in Chrome.

### In Node.js

Use Node.js 22.7 or later and Git. The first run builds native dependencies,
which need Python, Make and a C++ compiler on Unix, or Python and the
Visual Studio C++ build tools on Windows.

```sh
npx lif-coin --help
npx lif-coin
```

To run Lifcoin or Bitcoin from a source checkout, use the following commands.

```
git clone https://github.com/lif-zone/lif-coin
cd lif-coin
npm install
node bin/lif_node.js      # Lifcoin
node bin/btc_node.js      # Bitcoin
```

The chain is kept under `~/lif.store`. Run either one with `--help` for the
options.

| | P2P port | HTTP RPC port | Electrum WebSocket |
|---|---|---|---|
| Bitcoin | 8333 | 8332 | ws://IP:8332/electrum |
| Lifcoin | 8433 | 8432 | ws://IP:8432/electrum |

## Electrum server

The node answers the Electrum protocol (`blockchain.scripthash.*`,
`blockchain.transaction.*`, `blockchain.block.*`,
`blockchain.headers.subscribe`, `blockchain.estimatefee`, `server.*`), in
two ways:

- **WebSocket**, at `/electrum` on the node's HTTP RPC port (Node.js).
- **lifnet**, the peer-to-peer network of [LIF][lif.zone].
  A node running in a browser
  tab serves it this way too, so a wallet can use a full node that runs in a
  browser, with no server in between.

Electrum is served only while the node is synced to the tip of the network,
so a wallet never gets the history of a node that is behind.

[BlueWallet for the web][bluewallet] and [lif-wallet][LIF wallet] connect to
these Electrum services.

## What it adds to bcoin

- **Taproot**: BIP 340/341/342 validation (Schnorr signatures, key path and
  script path spends, tapscript) and bech32m addresses.
- **Electrum server**, built into the node.
- **Runs in the browser**: a full node in a tab, with the chain in IndexedDB.
- **Lifcoin**: its own network, the sha256lif proof of work, and a key-value
  store on the chain that holds the domain names of the
  [LIF Network][lif.zone].

## Disclaimer

Lifcoin does not guarantee you against theft or lost funds due to bugs, mishaps,
or your own incompetence. You and you alone are responsible for securing your
money or domain names.

## Contribution and License Agreement

If you contribute code to this project, you are implicitly allowing your code
to be distributed under the JPL and MIT license.
You are also implicitly verifying that
all code is your original work. `</legalese>`

## License

- Copyright (c) 1973-2026, Ben Shushan/Shar Yashuv/Kohen Tzedek (JEM Public License JPL)
- Copyright (c) 1977-2026, MTC Research and Development
- Copyright (c) 1978-2026, Douglas (Noel) Adams Software (DASoft, DNA Software)
- Copyright (c) 1984-2026, Jungo (Jungo Public License JPL)
- Copyright (c) 1996-2026, WinDriver (KRF Technology License)
- Copyright (c) 2001-2026, Nation Zone (ZON Public License)
- Copyright (c) 2004-2026, Hola Bright (Hola Public License)
- Copyright (c) 2014-2015, Fedor Indutny (MIT License).
- Copyright (c) 2014-2017, Christopher Jeffrey (MIT License).

See LICENSE for more info.

[bcoin]: https://github.com/bcoin-org/bcoin
[lif.zone]: https://lif.zone
[LIF wallet]: https://github.com/lif-zone/lif-wallet
[bluewallet]: https://github.com/lif-zone/BlueWallet
