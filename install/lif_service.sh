#!/bin/bash -e

export SYSTEMD_PAGER=cat
if [ "$1" == start ] ; then
  sudo systemctl daemon-reload
  sudo systemctl start lif-kernel
  sudo systemctl status --no-pager lif-kernel
  sudo systemctl start lif-coin
  sudo systemctl status --no-pager lif-coin
  sudo systemctl start lif-coin-lifnet
  sudo systemctl status --no-pager lif-coin-lifnet
elif [ "$1" == stop ] ; then
  sudo systemctl stop lif-kernel || true
  sudo systemctl stop lif-coin || true
  sudo systemctl stop lif-coin-lifnet || true
elif [ "$1" == restart ] ; then
  sudo systemctl daemon-reload
  sudo systemctl restart lif-kernel
  sudo systemctl status --no-pager lif-kernel
  sudo systemctl restart lif-coin
  sudo systemctl status --no-pager lif-coin
  sudo systemctl restart lif-coin-lifnet
  sudo systemctl status --no-pager lif-coin-lifnet
elif [ "$1" == status ] ; then
  sudo systemctl status --no-pager lif-kernel || true
  sudo systemctl status --no-pager lif-coin || true
  sudo systemctl status --no-pager lif-coin-lifnet || true
elif [ "$1" == enable ] ; then
  sudo systemctl enable lif-kernel
  sudo systemctl enable lif-coin
  sudo systemctl enable lif-coin-lifnet
elif [ "$1" == disable ] ; then
  sudo systemctl stop lif-kernel || true
  sudo systemctl disable lif-kernel
  sudo systemctl stop lif-coin || true
  sudo systemctl disable lif-coin
  sudo systemctl stop lif-coin-lifnet || true
  sudo systemctl disable lif-coin-lifnet
elif [ "$1" == is-enabled ] ; then
  sudo systemctl is-enabled lif-kernel || true
  sudo systemctl is-enabled lif-coin || true
  sudo systemctl is-enabled lif-coin-lifnet || true
elif [ "$1" == update ] ; then
  (cd ~/lif-kernel && git pull)
  (cd ~/lif-coin && git pull)
  ~/lif-coin/install/install_bin.sh
  echo "now run: lif_service.sh restart"
elif [ "$1" == install ] ; then
  # run this once on servers to remove annoying warning on dangrous scripts
  # npm config set allow-scripts=secp256k1,sodium-native --location=use
  $0 update
  ~/lif-coin/install/install_bin.sh
  (cd ~/lif-kernel && git restore package-lock.json && npm install --no-audit --no-fund)
  (cd ~/lif-coin && git restore package-lock.json && npm install --no-audit --no-fund)
elif [ "$1" == install_restart ] ; then
  $0 install
  $0 restart
else
  echo "lif_service.sh start|stop|restart|status|..."
  echo "  start: starts systemd services"
  echo "  stop: stops systemd services"
  echo "  restart - stop and starts systemd services"
  echo "  status: shows status of systemd services"
  echo "  disable: disable systemd services"
  echo "  enable: enable systemd services (will run on reboot)"
  echo "  is-enabled: shows services status: enabled/running/last log..."
  echo "  update: updates git trees"
  echo "  install: installs ~/bin, systemd, git pull and npm install"
  echo "  install_restart: install+restart"
  echo "view log (lif-coin lif-kernel lif-coin-lifnet)"
  echo "  journalctl -u  lif-coin -e"
fi

