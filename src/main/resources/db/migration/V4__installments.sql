alter table expense
    add column installment_group uuid,
    add column installment_number smallint,
    add column installment_total smallint;

alter table expense
    add constraint expense_installments_check check (
        (installment_group is null and installment_number is null and installment_total is null)
        or (
            installment_group is not null
            and installment_total between 2 and 48
            and installment_number between 1 and installment_total
        )
    );

create unique index expense_installment_slot
    on expense(owner, installment_group, installment_number)
    where installment_group is not null;
