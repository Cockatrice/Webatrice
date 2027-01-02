---
'@cockatrice/datatrice': minor
---

Fixed “Cannot find module 'redux'” type errors from React Redux when npm installs Datatrice with `--install-strategy=nested`.

`redux` is now a required peer dependency, which npm installs by default. Other package managers may ask you to add it, even if you don't use React. `@cockatrice/datatrice/react` needs Redux 5, as React Redux 9 does. Projects that only use the core library can keep an existing Redux 3 or 4, because Datatrice now takes its Redux types from Redux Toolkit.
