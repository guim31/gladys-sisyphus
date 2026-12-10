# Sisyphus

Controle una mesa de arena cinética Sisyphus desde Gladys, en su red local: despertarla o ponerla
en reposo, reproducir y pausar, elegir una lista, seguir la pista que se está dibujando, ajustar el
brillo de la iluminación y la velocidad de la bola. La integración se comunica con la mesa como la
aplicación Sisyphus: la API HTTP del servidor de la mesa (puerto 3002) para las órdenes, y su
conexión en directo (Socket.IO) para los cambios, de modo que una pausa hecha desde la aplicación
aparece al instante en Gladys.

> **Desarrollada sin el hardware: sus comentarios son bienvenidos.** La integración sigue el código
> del servidor de la mesa y la biblioteca `sisyphus-control` que usa Home Assistant, y se probó con
> una mesa simulada. Si algo se comporta de otra manera en la suya, dígalo en el foro de Gladys o en
> una issue de GitHub.

## Lo que obtiene

Un dispositivo por mesa, con el nombre de la aplicación Sisyphus, con:

| Función          | Qué hace                                                                     |
| ---------------- | ---------------------------------------------------------------------------- |
| **Despierta**    | encendido = despierta, apagado = en reposo (luz apagada, bola en pausa)      |
| **Reproducción** | encendido = la bola dibuja (o vuelve al centro), apagado = pausa o terminado |
| **Brillo**       | la iluminación de la mesa, de 0 a 100 %                                      |
| **Velocidad**    | la velocidad de la bola, de 0 a 100 % del rango de la mesa                   |
| **Lista**        | la lista en reproducción, a elegir entre las listas de la mesa               |
| **Pista actual** | el nombre de la pista que se está dibujando (solo lectura)                   |

La lista de listas se lee en la mesa: una lista añadida en la aplicación aparece en las opciones.
«Ninguna (pista sola)» significa que la mesa dibuja una pista fuera de cualquier lista.

## Configuración

1. Busque la **dirección IP** de la mesa (ajustes de la mesa en la aplicación Sisyphus, o su router)
   y fíjela en su router.
2. En Gladys, abra la integración e introduzca la **dirección IP**. El **puerto** se queda en 3002.
3. El **intervalo de respaldo** (60 s por defecto) es la frecuencia con la que Gladys lee el estado
   mientras la conexión en directo está cortada; con la conexión en directo, los cambios llegan al
   instante.
4. El **idioma** fija los nombres de las funciones (al añadir el dispositivo) y los textos enviados
   a las escenas.
5. Abra la pestaña **Descubrir** y añada la mesa.

## Acciones

**Probar la conexión** lee la mesa y responde con su nombre y el número de listas y pistas, o dice
por qué ha fallado.

## Escenas

Disparadores:

- **Sisyphus: nueva pista**: la mesa empieza a dibujar otra pista. La escena recibe la pista y la
  lista (para anunciarla, por ejemplo). Puede filtrar por un nombre de pista.
- **Sisyphus: dibujo terminado**: la mesa se detuvo sola al final de su lista o pista. Una pausa no
  lo dispara.

Acciones:

- **Sisyphus: reproducir una lista**: por su nombre (sin importar mayúsculas), en orden o aleatoria.
- **Sisyphus: dibujar una pista**: una sola pista de la biblioteca, por su nombre.

Las funciones también se usan como siempre: despertar la mesa por la mañana, pausarla por la noche,
atenuar su luz con la de la habitación.

## Panel

El widget **Mesa Sisyphus** muestra el estado, la lista, la pista y el brillo, con un botón de
reproducción/pausa y un botón de reposo/despertar. Cada bloque se puede ocultar en los ajustes del
widget.

## Límites

- Una mesa por integración.
- Las pistas no se ofrecen en una función (una biblioteca tiene cientos): use la acción de escena
  para dibujar una por su nombre.
- Sin pista siguiente ni anterior: el servidor de la mesa solo la ofrece en condiciones que controla
  la aplicación.
- Los patrones y colores de los LED, el horario de reposo y los ajustes de aleatorio y bucle siguen
  en la aplicación Sisyphus (la acción de escena puede fijar el aleatorio al iniciar una lista).
- Solo red local: Gladys y la mesa deben alcanzarse (sin nube).

## Solución de problemas

- **«Sin respuesta de la mesa Sisyphus»**: compruebe la dirección IP, que la mesa está encendida y
  en la misma red que Gladys, y que la aplicación Sisyphus la alcanza.
- **«Respuesta inesperada»**: la dirección no es la de una mesa Sisyphus.
- **Los valores llegan con retraso**: la conexión en directo está cortada y Gladys lee el estado en
  el intervalo de respaldo; se vuelve a conectar sola.
- Para más detalle, ponga el nivel de registro en debug (`LOG_LEVEL=debug`) y consulte los
  registros de la integración.
