# Translations

Team Quiz speaks the 58 languages Leafen does. Its screen's words are
`ui/locales/<language>.json`, one file a language named by Leafen's language
codes, and its listing's `name`, `description` and `changes` are in
`leafen-service-app.json`, by language. Leafen's app SDK (`ui/leafen.js`,
`words()`) reads the file of each person's language; a word or a language
missing reads English.

| Languages | Where the words come from |
|---|---|
| `en` | The original |
| `ko` | Written by Leafen's maintainers |
| the other 56: `ja` `zh-Hans` `zh-Hant` `es` `fr` `de` `pt-BR` `pt-PT` `it` `nl` `sv` `da` `nb` `fi` `pl` `cs` `sk` `hu` `ro` `el` `hr` `sr` `sl` `bg` `uk` `ru` `ar` `he` `fa` `ur` `hi` `bn` `ta` `te` `mr` `gu` `kn` `pa` `ml` `ne` `si` `vi` `th` `id` `ms` `fil` `my` `km` `tr` `az` `kk` `uz` `sw` `am` `af` `ha` | DeepSeek · not yet reviewed — machine translation (DeepSeek V4.1 Flash), checked by machine for placeholders, plural forms and script, not yet by a person |

A correction is welcome as a pull request against the language's file.
