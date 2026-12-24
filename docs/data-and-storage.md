# Page data and privacy

- HTML that a user pastes or opens stays in the browser tab. It is not uploaded, logged or kept after the tab closes.
- It runs in a sandboxed frame with an opaque origin and no network access, as described in [architecture.md](architecture.md).
- Files up to 1 MB are accepted. Larger ones are refused with a clear message.
- Language and motion settings are the only values kept in local storage.
- Command line runs write reports to the folder the user names. Test only pages you own or may test.
