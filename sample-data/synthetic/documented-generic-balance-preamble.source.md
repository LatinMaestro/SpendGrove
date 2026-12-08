# Documented generic balance-preamble CSV

The column order and opening balance-summary record shape are based on the [author-documented sample](https://github.com/datageodude/finance-app/blob/main/reference/bank-csv-notes.md). The source author does not name the bank; do not assign a bank profile or claim current bank-native verification.

The fixture is written from scratch with invented dates, amounts, narration, account label and running balances. It also exercises BOM, CRLF, surrounding header spaces and a quoted comma. Only the recognised opening balance-summary records are excluded from transactions; the transaction amounts remain signed and the existing explicit import confirmation applies.
