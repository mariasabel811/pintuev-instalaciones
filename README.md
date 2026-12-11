# Instalaciones EV · Pintuley

App web para el celular donde David registra las instalaciones de Daniel, Juan marca lo facturado y todos ven el saldo neto con Daniel.

- Reglas: utilidad 10% desde $3.000.000, 15% por debajo. Si el pago entró a Daniel, Daniel debe la utilidad; si entró a Pintuley o David, Pintuley debe la parte de Daniel. Con saldo pendiente o pagos repartidos, la deuda queda "por definir" hasta que se escriba lo que dijo David.
- Cada corrección o borrado queda en el historial con quién lo hizo y qué cambió.
- Cuadres: pagos entre Daniel y Pintuley que bajan el saldo.
- Compra y venta: lo que se compra para revender. Al que puso la plata (o la mercancía, si se le compró a Daniel) se le devuelve el costo; de la ganancia, a Daniel le toca lo que se escriba en cada venta y el resto es de Pintuley.
- Gastos: quién lo pagó y de quién es (Pintuley, Daniel o mitad y mitad). El que pagó lo que no era suyo queda como acreedor.
- Sistema Pintuley: cada compra, venta y gasto lleva el número que da el sistema de Pintuley (y cada instalación su N° de factura y N° de compra a Daniel). El tablero muestra "Falta meter al sistema" y una instalación no pasa a 100% sin el N° de compra a Daniel.
- Menú: a la izquierda (en el celular, el botón ☰). Secciones: Resumen, Proyectos, Compras y ventas, Gastos, Eventos, Por cobrar, Falta meter al sistema, Agenda, Cuadres, Cambios y Ajustes. Una tarjeta abierta a la vez.
- Eventos: reuniones y citas sin plata; salen en la Agenda y no tocan las cuentas. Un proyecto "por hacer" se puede pasar a evento.
- Forma de pago: Transferencia, Efectivo o Crédito. Crédito deja el valor como saldo pendiente con plazo en días y lo manda a "Por cobrar".
- Crédito: instalaciones con saldo pendiente y ventas a crédito llevan los días de plazo, salen en "Por cobrar" con su vencimiento y ahí se registra el pago cuando entra la plata.

## Puesta en marcha

1. **Supabase**: SQL Editor → pega `supabase/esquema.sql` y dale Run. Luego corre `supabase/02-usuarios.sql`, `supabase/03-tipos-trabajo.sql`, `supabase/04-etapas.sql`, `supabase/05-abonos-reprogramaciones.sql`, `supabase/06-utilidad-manual.sql`, `supabase/07-agenda.sql`, `supabase/08-plazos.sql`, `supabase/09-compras-gastos.sql`, `supabase/10-sistema-pintuley.sql`, `supabase/11-eventos.sql`, `supabase/12-forma-pago.sql`, `supabase/13-ventas-parciales.sql`, `supabase/14-comisiones.sql`, `supabase/15-cruce-cuentas.sql` y después `datos-iniciales.sql` (no está en este repositorio porque lleva celulares, claves y clientes).
2. **Vercel**: Add New → Project → importa este repositorio. En Environment Variables agrega:
   - `SUPABASE_URL` (Supabase → Project Settings → API → Project URL)
   - `SUPABASE_SERVICE_ROLE_KEY` (misma pantalla, la clave `service_role`, nunca la pongas en el código)
3. Deploy. En el celular abre el enlace y en el menú del navegador elige "Agregar a pantalla de inicio".

Cada persona entra con su número de celular y una clave de 6 números, y puede cambiar la clave desde "Cuenta". El administrador crea usuarios, cambia celulares, claves y permisos, y desactiva usuarios desde la pestaña Usuarios.

## Permisos
| Persona | Rol | Puede |
|---|---|---|
| David | registra | registrar, corregir, borrar, cuadres, marcar facturado |
| Daniel | ingeniero | registrar, corregir, borrar, cuadres |
| Juan | admin | todo, y crea o edita usuarios desde la pestaña Usuarios |

Pruebas de las reglas: `npm test`.
