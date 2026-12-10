# Notify Nl Plugin

E-mail SMS en brieven versturen via NotifyNL.

## Documentation

- [Getting Started](documentation/getting-started.md) — setup, running, and development instructions
- [Plugin Documentation](documentation/plugin.md) — plugin details and configuration
- [Release notes](documentation/release-notes.md) — versiegeschiedenis en wijzigingen

## External plugin

`external-plugin/` holds a first version of this plugin as a Valtimo external plugin
(`ritense.notify-nl`, WebAssembly). It provides the shared mail contract `nl.gzac.mail@1`
(`send-rendered` and `send-template`) and a direct `send-email` action. SMS, letters and the template
and message lookups are not ported yet. See
[NotifyNL als externe plugin](documentation/externe-plugin.md) (Dutch) for installation and settings,
and [external-plugin/README.md](external-plugin/README.md) for building.

## Contact

Erik de Vries (Ritense)
