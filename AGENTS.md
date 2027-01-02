# User permissions

- Ask the user and wait for explicit approval before each SSH operation,
  including read-only access, scp, sftp and Git over SSH.
- Ask the user and wait for explicit approval before each use of sudo,
  including passwordless sudo.
- Never stage, commit or push changes. Give the user the commands to run.
  List exact files and give a separate block per repository, ending in git push.
- Never remove directories under the user's home directory. Give the user
  the removal commands to run.

These rules also apply to scripts and tools. A deployment request, saved
credentials or automatic tool approval does not grant permission.
