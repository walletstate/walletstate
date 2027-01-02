# Changelog

## [0.6.0](https://github.com/walletstate/walletstate/compare/v0.5.0...v0.6.0) (2027-01-02)


### Features

* add a money flow card to dashboards ([#49](https://github.com/walletstate/walletstate/issues/49)) ([81c16fa](https://github.com/walletstate/walletstate/commit/81c16fa5e433242c734bcec05eabd24bb460a91dd97eaed9efe8a9913f75bab3))
* add a ratio card to dashboards ([#50](https://github.com/walletstate/walletstate/issues/50)) ([6e9b38b](https://github.com/walletstate/walletstate/commit/6e9b38b1f2393a828a5980cdf300c63be0ee28fa89a13a3a9b934a06cfa3b9f3))
* show the price chart of an asset and choose price sources ([#47](https://github.com/walletstate/walletstate/issues/47)) ([aae63ff](https://github.com/walletstate/walletstate/commit/aae63ffe99818dab608db3932272c26d6fa74b9ea37941eb60d964a040494ed2))


### Bug Fixes

* **web:** fill in the asset of a new entry when the assets load late ([#60](https://github.com/walletstate/walletstate/issues/60)) ([d8bd7ec](https://github.com/walletstate/walletstate/commit/d8bd7ec798626c19adb494f3fae15f9514247e9a03230ed5ed227cc2d423098c))
* **web:** scroll the filter column on its own and keep the app whole ([#61](https://github.com/walletstate/walletstate/issues/61)) ([6d141da](https://github.com/walletstate/walletstate/commit/6d141dac9a53806b6765ef71a1e82f1de79141e9ad71e1323bc455b0dcd5da1e))
* **web:** show the arrow of filter sections at the end and turn it when folded ([#59](https://github.com/walletstate/walletstate/issues/59)) ([b620d7d](https://github.com/walletstate/walletstate/commit/b620d7de96a836860da7fb4ff2b6cd0678612054fbab0a3233d14b86b8b6a68e))


### Refactoring

* **server:** share error, validation and test helpers ([#54](https://github.com/walletstate/walletstate/issues/54)) ([c86c071](https://github.com/walletstate/walletstate/commit/c86c07167c34c32a6898f88e4734a96e8930b8b423dde77b025775f12d15b61a))
* **server:** share ledger sums and the rules of deposits and holdings ([#55](https://github.com/walletstate/walletstate/issues/55)) ([fa27286](https://github.com/walletstate/walletstate/commit/fa27286399144d5cd327b34e9944883689664f888423173d6c7f466e4525ebfd))
* **web:** share the code of folder trees, dialogs and e2e helpers ([#58](https://github.com/walletstate/walletstate/issues/58)) ([a8fae9c](https://github.com/walletstate/walletstate/commit/a8fae9caa1de418abc82cc207cd8306aad46e2b2f4af12d6369aa1781ccd8227))
* **web:** share the data, period and marking code of cards and charts ([#56](https://github.com/walletstate/walletstate/issues/56)) ([1e9c684](https://github.com/walletstate/walletstate/commit/1e9c684aa840d17f06cfda48e137d89a30cd8b206e4c7d9761355301458cbd86))
* **web:** share the loading code of stores, analytics pages and searchable selects ([#57](https://github.com/walletstate/walletstate/issues/57)) ([bf71a38](https://github.com/walletstate/walletstate/commit/bf71a383aa30888e8afcf85f2af34a3d3ca26434dfa32cdae8ad1063230a2d19))

## [0.5.0](https://github.com/walletstate/walletstate/compare/v0.4.0...v0.5.0) (2026-12-28)


### Features

* choose a common period, step and currency for a dashboard ([#44](https://github.com/walletstate/walletstate/issues/44)) ([2c51bff](https://github.com/walletstate/walletstate/commit/2c51bffa90038bc811d93f24f8f2cc4076d757b9821f026727ad3563924d5073))
* show folders with their categories on two rings ([#42](https://github.com/walletstate/walletstate/issues/42)) ([f153c64](https://github.com/walletstate/walletstate/commit/f153c64be7403ecf21442d58a75d45c41e4673fcef5c5a29b7d89d4217a0e3af))


### Bug Fixes

* **web:** keep the ring in place while its rows scroll ([#45](https://github.com/walletstate/walletstate/issues/45)) ([9d62298](https://github.com/walletstate/walletstate/commit/9d622988280780a4ad6a8c9f95495c76713f6bad23a7d43adc9aba9b725e33b3))

## [0.4.0](https://github.com/walletstate/walletstate/compare/v0.3.1...v0.4.0) (2026-12-26)


### ⚠ BREAKING CHANGES

* let AI assistants keep the global data through an admin MCP ([#38](https://github.com/walletstate/walletstate/issues/38))

### Features

* let AI assistants keep the global data through an admin MCP ([#38](https://github.com/walletstate/walletstate/issues/38)) ([cd0df56](https://github.com/walletstate/walletstate/commit/cd0df567c107d5aa11896a6b51a850adf76009c141555f091fe57ee64eaee9f4))
* show net income over time on a dashboard card ([#41](https://github.com/walletstate/walletstate/issues/41)) ([e10b18a](https://github.com/walletstate/walletstate/commit/e10b18ad5153a2c7e1179261941316457e1696f3a3a091179d757f2deccde45f))
* show top categories as a pie chart on dashboards ([#35](https://github.com/walletstate/walletstate/issues/35)) ([fb89fc4](https://github.com/walletstate/walletstate/commit/fb89fc40232983f93a0b7231c5bbe464791d601b01df3037a22b884ebc317368))
* show what the balance consists of on dashboards ([#39](https://github.com/walletstate/walletstate/issues/39)) ([b2bcc51](https://github.com/walletstate/walletstate/commit/b2bcc5184f5530cf4e32e3d80a5e2985c6b5156ec70731634803462a2883c898))
* value net worth by market prices ([#37](https://github.com/walletstate/walletstate/issues/37)) ([4941dfd](https://github.com/walletstate/walletstate/commit/4941dfd205a16fb1ef00ee310052b6adc92db66eb0e16f9692ce027c74bb6dc9))


### Bug Fixes

* keep dashboards working with cards of a newer version ([#40](https://github.com/walletstate/walletstate/issues/40)) ([5b7fb8d](https://github.com/walletstate/walletstate/commit/5b7fb8dab776f600fe2c2832241cf5efc9180059f4a560fccf1c55de17d3304f))

## [0.3.1](https://github.com/walletstate/walletstate/compare/v0.3.0...v0.3.1) (2026-12-23)


### Bug Fixes

* **web:** draw Ukrainian text in IBM Plex Sans, serve fonts locally ([#30](https://github.com/walletstate/walletstate/issues/30)) ([80033d0](https://github.com/walletstate/walletstate/commit/80033d006d74bb0d90f9e22c50cf44f24d991a34f5ecf78626bf4ac880626775))
* **web:** keep names and options readable in two narrow tables ([#32](https://github.com/walletstate/walletstate/issues/32)) ([e9c1fb8](https://github.com/walletstate/walletstate/commit/e9c1fb84c238db890e59e3555dc8710c2adfed3a9e34d912ca5680530b38d204))
* **web:** keep the payment schedule and the mapper's save button clear ([#33](https://github.com/walletstate/walletstate/issues/33)) ([56bf8ed](https://github.com/walletstate/walletstate/commit/56bf8ed0bcc97aaee54254358d669873b3257c6425c0535201ab837238e8202e))
* **web:** restore the two columns of detail pages and phone layouts ([#27](https://github.com/walletstate/walletstate/issues/27)) ([0a2f7a3](https://github.com/walletstate/walletstate/commit/0a2f7a375d5a30548382e9386c84699ea30eb3bb64198d1346e2e93a89f6f57c))

## [0.3.0](https://github.com/walletstate/walletstate/compare/v0.2.0...v0.3.0) (2026-12-20)


### Features

* add chart cards and sums in one currency to dashboards ([#19](https://github.com/walletstate/walletstate/issues/19)) ([61c5023](https://github.com/walletstate/walletstate/commit/61c50238b0febd9baa3ac9ad5301d8d63aaec48218f2aee7a5d137ecc9789e08))
* add charts, net worth and one currency to analytics ([#18](https://github.com/walletstate/walletstate/issues/18)) ([5a39ccf](https://github.com/walletstate/walletstate/commit/5a39ccff70439b72a538ab83c2d24d64f84ff55c82805f9cb37ced0994d7b91b))
* add dashboards to the home page ([#14](https://github.com/walletstate/walletstate/issues/14)) ([88f7570](https://github.com/walletstate/walletstate/commit/88f7570e181774ea236b3ec70c2b5faaaf5c91a08e07eb6b60108893d9ce81a8))
* add entries, unsorted and upcoming payments cards ([#17](https://github.com/walletstate/walletstate/issues/17)) ([07c02a8](https://github.com/walletstate/walletstate/commit/07c02a8736e37575db95f99384fd3420933859d7620dfffba559493dbbc848de))
* add spending and top categories cards to dashboards ([#16](https://github.com/walletstate/walletstate/issues/16)) ([6e6a360](https://github.com/walletstate/walletstate/commit/6e6a3604f7b0a20253500472ae9f25e34072fd1e32bd5f180a0380f94c73bfad))
* group analytics by account or subject, show balances on a date ([#20](https://github.com/walletstate/walletstate/issues/20)) ([b5a5e8e](https://github.com/walletstate/walletstate/commit/b5a5e8e70f01a764525b33f726b1c0016e132490d8eb899d99180cd6751a112f))


### Bug Fixes

* **web:** name nested folders by path and tidy dashboard editing ([#21](https://github.com/walletstate/walletstate/issues/21)) ([5201cd9](https://github.com/walletstate/walletstate/commit/5201cd9f92bdeb2cd652f64bc0842daca4ab5d8e071de2068520f6710b2a71d8))

## [0.2.0](https://github.com/walletstate/walletstate/compare/v0.1.0...v0.2.0) (2026-12-18)


### ⚠ BREAKING CHANGES

* **server:** convert through several pivot currencies ([#5](https://github.com/walletstate/walletstate/issues/5))

### Features

* add the market prices admin page ([#3](https://github.com/walletstate/walletstate/issues/3)) ([0507e05](https://github.com/walletstate/walletstate/commit/0507e05a34defaf9c36838134b5ab151227c10cac10ab1d6c476aafc85ca2115))
* **server:** convert through several pivot currencies ([#5](https://github.com/walletstate/walletstate/issues/5)) ([498e841](https://github.com/walletstate/walletstate/commit/498e8412fb1543ab8fd1493a3bac30c395d52b4f315f7becc14bc37015b3d4d8))


### Bug Fixes

* **web:** keep names whole where the system font is wide ([#11](https://github.com/walletstate/walletstate/issues/11)) ([d3b6d4e](https://github.com/walletstate/walletstate/commit/d3b6d4e50a241bc31d112b4be1260bdbef6b8f0ff1faa5b5caff23dd68b638ec))
* **web:** load the icon picker's pictures as they come into view ([#8](https://github.com/walletstate/walletstate/issues/8)) ([6ca7e95](https://github.com/walletstate/walletstate/commit/6ca7e95ce95c9739756c3f9975a9dfeec9a6c34e5f1c9bc158c89e0e1e48810b))
* **web:** match entry shapes by role and check amounts against the asset's scale ([#10](https://github.com/walletstate/walletstate/issues/10)) ([30e9d39](https://github.com/walletstate/walletstate/commit/30e9d39a542ebe12d7ca0847764a0cd8fe033b8721c745d48dfd79925945558e))
* **web:** polish lookups, imports, filters, the user menu and advanced postings after QA ([#9](https://github.com/walletstate/walletstate/issues/9)) ([f09326c](https://github.com/walletstate/walletstate/commit/f09326cdc810653bfac0d473d7a4a723591bb8bf56643b9e994a23e7704f7bcc))

## 0.1.0 (2026-12-15)


### Features

* first public version of WalletState ([359b110](https://github.com/walletstate/walletstate/commit/359b11074595907622b50abcf7250e1cb21950feb29fd9c2da33a8078d7a2b7f))


### Bug Fixes

* accept the release pull request of the first release in the migration check ([#2](https://github.com/walletstate/walletstate/issues/2)) ([ffdfa6b](https://github.com/walletstate/walletstate/commit/ffdfa6b3d227f84fae0f247e1b51697c20250e2f89ddc65ed7c0049bc9da9c16))
