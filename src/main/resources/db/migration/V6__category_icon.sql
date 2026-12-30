alter table category
    add column icon varchar(32);

alter table category
    add constraint category_icon_check check (
        icon is null
        or icon in (
            'utensils', 'coffee', 'cart', 'car', 'bus', 'fuel', 'home', 'bolt',
            'wifi', 'heart', 'pill', 'dumbbell', 'bag', 'shirt', 'film', 'music',
            'gamepad', 'book', 'graduation', 'plane', 'paw', 'gift', 'baby',
            'wrench', 'phone', 'laptop', 'briefcase', 'bank', 'receipt', 'tag'
        )
    );
