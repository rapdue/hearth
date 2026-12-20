# Security

Hearth runs commands on the machine it runs on and has no login. It is meant for one user on
their own computer: it listens on 127.0.0.1 and answers only loopback host names (and the names
in `HEARTH_HOSTS`). Running it reachable from a network is not supported.

## Reporting a problem

Please do not open a public issue for a security problem. Use
[GitHub's private vulnerability reporting](https://github.com/rapdue/hearth/security/advisories/new)
instead. You will get an answer within a few days.
