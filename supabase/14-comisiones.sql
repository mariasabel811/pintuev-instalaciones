-- Comisión de Estefanía (u otra persona) incluida en el costo de una compra.
-- La compra anota cuánta comisión trae el costo; la deuda Daniel -> Estefanía solo nace
-- cuando se registra la venta y se marca que la vendió ella. Se puede correr más de una vez sin dañar nada.
alter table movimientos add column if not exists comision_incluida  bigint not null default 0; -- comisión que trae el costo de esta fila
alter table movimientos add column if not exists comision_para      text;                      -- a quién se le debe (Estefanía)
alter table movimientos add column if not exists comision_deuda     bigint not null default 0; -- lo que Daniel le debe: vale comision_incluida si la venta la hizo ella
alter table movimientos add column if not exists comision_pagada_en  date;                     -- cuándo se le pagó (vacío = pendiente)
alter table movimientos add column if not exists comision_pagada_por text check (comision_pagada_por is null or comision_pagada_por in ('Daniel','Pintuley'));
