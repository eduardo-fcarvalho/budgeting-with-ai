alter table expense
    add column kind varchar(16) not null default 'expense';

alter table expense
    add constraint expense_kind_check check (kind in ('expense', 'income'));

alter table expense
    add constraint expense_income_no_installments_check check (
        kind = 'expense' or installment_group is null
    );
