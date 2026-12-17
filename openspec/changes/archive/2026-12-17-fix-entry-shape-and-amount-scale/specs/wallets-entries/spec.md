## ADDED Requirements

### Requirement: Simple form shape ignores posting order
Wherever the web app asks whether an entry has a simple form's shape (the path and amounts of its
row in «Операції», the tab «Редагувати» opens, the form's «s» postings that carry the subject), it
SHALL match each posting by its account role (holding, `Conversion`, category or fee category),
sign and asset, never by the postings' order. Saving such an entry on its simple tab stores the
form's own order.

#### Scenario: A reordered exchange reads as an exchange
- **GIVEN** an exchange written through the API with the postings Bank UAH −4 100 UAH, Bank USD +100 USD, Conversion +4 100 UAH and Conversion −100 USD, in that order
- **WHEN** a member opens «Операції»
- **THEN** its row shows the path Bank UAH → Bank USD, −4 100,00 ₴ and +100,00 $, as an exchange made with «Обмін» does

#### Scenario: A reordered exchange opens on «Обмін»
- **GIVEN** the exchange of «A reordered exchange reads as an exchange»
- **WHEN** a member presses «Редагувати» on its page
- **THEN** the dialog opens on «Обмін» with Bank UAH 4 100 UAH and Bank USD 100 USD

### Requirement: Entry dialog amounts within the asset's scale
Every amount field of the entry dialog (the simple tabs, the fee and «Розширена») SHALL refuse an
amount with more decimal places than its asset's scale, when the asset has one, with «Не більше
N знаків після коми.» under the field. An amount kept unchanged from the entry being edited is
accepted. The API keeps the wider limit of «Entry fields and validation».

#### Scenario: An amount finer than the asset
- **WHEN** a member enters 12,345 in «Сума» on «Витрата» with UAH (scale 2) and leaves the field
- **THEN** «Не більше 2 знаків після коми.» shows under it and saving is refused

#### Scenario: An older fine amount stays editable
- **GIVEN** an entry written through the API with Wallet ETH −0.123456789 ETH and Swap +0.123456789 ETH, ETH having scale 8
- **WHEN** a member edits only its description on «Розширена» and saves
- **THEN** the entry is saved with its amounts unchanged
