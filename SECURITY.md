# Security Policy

## Supported versions

Security fixes are provided for the latest published version of Bedrock Серверы.

## Reporting a vulnerability

Please do not open a public issue for a suspected vulnerability. Use GitHub's
**Report a vulnerability** action in the repository Security tab to create a
private security advisory. Include the affected version, reproduction steps,
impact, and any proof-of-concept files that are safe to share.

Do not attach real Minecraft worlds, account tokens, Xbox identifiers, private
server addresses, or other personal data. A maintainer will acknowledge a valid
report through the private advisory before disclosure is coordinated.

## Security boundaries

The application manages local files and processes with the current Windows
user's permissions. Imported Minecraft archives are untrusted input. Never run
the application as Administrator merely to manage a server.
