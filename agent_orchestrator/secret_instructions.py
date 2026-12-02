"""Credential-request guidance supplied to SiLing-managed agent conversations."""


def instructions() -> str:
    return '''[SiLing session secret requests]
When a task needs a missing credential, automatically request it through SiLing;
do not ask the user to copy instructions or paste a secret into chat, terminal,
command arguments, or a file. Do not search unrelated credential stores.
Run: siling secret request --name ENV_VAR --cwd /absolute/project --reason "Why needed" -- /absolute/executable args
Replace the placeholders with the required environment-variable name, real local
working directory and exact bounded command. Never include the secret value.
The command must read ENV_VAR from its environment, not print, persist or export
credentials. SiLing opens a masked input and approval card in the user's pane.
Tell the user to approve that card; do not approve it yourself or bypass rejection.
Use siling secret requests to check the returned request id. Pending is NOT success:
wait for approval, avoid repeated requests or tight polling, and proceed only on
completed with exit_code 0. Cancelled, failed or timed_out requires user guidance.
Approval is required unless the user explicitly remembered this exact command in this session.
Cached or saved values alone do not grant approval. Never set or expand authorization yourself.
Execution is on the Dashboard host, NOT the existing terminal/SSH shell; use only
paths and executables on that host. One variable per request, maximum 120 seconds.
Only exit status returns; stdout/stderr are withheld. Do not promise command output.
If unavailable or unsuitable, explain the limitation without requesting raw secrets.
This is standing guidance, not a task: do not request a secret until one is needed.'''


if __name__ == '__main__':
    print(instructions())
