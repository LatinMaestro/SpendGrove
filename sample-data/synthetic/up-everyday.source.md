# Up retail transaction export fixture

All amounts, names, and account-number-shaped placeholders are invented. Only
the column labels follow Up's [CSV export documentation](https://up.com.au/blog/csv-custom-savings-viewer/).
Use its transaction Time (not Settled Date), its Description, and signed Total
(AUD), the net account effect. Neither subtotal, the foreign-currency amount,
nor fee or round-up columns are alternate transaction amounts.

The linked public template did not expose an example row format. The ISO and
Australian date/time spellings in this fixture are supported parser inputs,
not a claim about the exact timestamp spelling of every Up app version.
