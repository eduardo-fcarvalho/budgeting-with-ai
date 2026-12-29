alter table expense
    add column payment_method varchar(16);

alter table expense
    add constraint expense_payment_method_check check (
        payment_method is null
        or payment_method in ('pix', 'credit', 'debit', 'cash')
    );

alter table expense
    add constraint expense_installment_payment_method_check check (
        installment_group is null
        or payment_method is null
        or payment_method = 'credit'
    );
