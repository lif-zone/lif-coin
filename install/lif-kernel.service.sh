#!/bin/bash
cd /home/lif/lif-kernel
sudo systemd-run --pty --uid=lif --property=AmbientCapabilities=CAP_NET_BIND_SERVICE node /home/lif/lif-kernel/bin/lif-gateway.js -s

