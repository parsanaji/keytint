<p align="center"><a href="https://keytint.parsanaji.com"><img src="assets/og.png" width="820" alt="KeyTint: keyboard lights, keys and macros, from a web page"></a></p>

<p align="center"><b>Change your keyboard's lights, keys and macros from a web page.</b><br>
No install. No account. No "gaming hub" that wants to start with Windows.</p>

<p align="center">
<a href="https://keytint.parsanaji.com"><img src="https://img.shields.io/badge/open-keytint.parsanaji.com-8b7bff" alt="Open keytint.parsanaji.com"></a>
<a href="https://github.com/parsanaji/keytint/actions/workflows/ci.yml"><img src="https://github.com/parsanaji/keytint/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
<img src="https://img.shields.io/badge/dependencies-0-4ad295" alt="Zero runtime dependencies">
</p>

<p align="center">
<a href="https://keytint.parsanaji.com"><b>Open KeyTint</b></a> &nbsp;·&nbsp;
<a href="https://keytint.parsanaji.com/?demo"><b>Try it without a keyboard</b></a>
</p>

![The Keys tab: a picture of the keyboard with one key selected and a list of things it can do](docs/images/keys.png)

KeyTint is made for the **ZUOYA GMK67 V2** and talks to it straight from Chrome or Edge.

## What you get

- **Lighting you can see while you pick it.** Color wheel, brightness, speed and effects change live on the keyboard. Nothing is kept until you say so.
- **Any key, any job.** Click a key on the picture, choose what it does. Media keys, shortcuts, layers, nothing at all.
- **The knob too.** Turn left, turn right and press, each on its own.
- **Macros.** Type text, press shortcuts, replay recorded keys, wait. 16 slots, and a meter that shows how much room is left.
- **A way back.** A backup downloads before the first change that sticks. Every key you change has a "Put back" button.

| Lighting | Macros |
| --- | --- |
| ![The Lighting tab with its color wheel](docs/images/lighting.png) | ![The Macros tab with a macro made of text, a shortcut and a pause](docs/images/macros.png) |

<sub>Pictures show the demo keyboard.</sub>

## Use it

1. Plug the keyboard in with its USB cable and set its switch to wired mode.
2. Open [keytint.parsanaji.com](https://keytint.parsanaji.com) in Chrome or Edge on a computer.
3. Click **Connect keyboard** and pick **ZUOYA GMK67 V2**.

If it will not connect, close other keyboard apps first (VIA, for example). On Linux, your user also needs permission to open the keyboard's `hidraw` device.

## Will it work with my keyboard?

Only the ZUOYA GMK67 V2 (USB `36B0:3068`) is supported. The page does not offer to connect to anything else.

The keyboard speaks the [VIA](https://www.caniusevia.com/) protocol, so other VIA boards are not far off. They would need their own layout in [`js/layout.js`](js/layout.js), their own USB IDs in [`js/webhid-transport.js`](js/webhid-transport.js), and someone brave to test it.

## Good to know

- **Tested so far:** reading everything and setting brightness on a real GMK67 V2. Saving keys and macros is tested on the simulated keyboard only.
- **No per-key colors.** The stock firmware lights the whole board at once.
- **No passwords in macros.** Anyone holding the keyboard, or a backup file, can read them.
- **Macros type like a US keyboard.** Accents and emoji are out.
- **Macros press keys and nothing else.** They cannot start programs by themselves.
- **It cannot flash or erase the firmware.** The reset, erase and bootloader commands are left out on purpose, and a test fails if one shows up.

## Privacy

The page is static files. There is no database behind it and no analytics on it. Your settings travel between your browser and your keyboard. Backups are files on your own computer.

## How it works

| Part | Job |
| --- | --- |
| `js/via.js` | The keyboard's language: builds and reads 32-byte messages. |
| `js/client.js` | Sends one message at a time, with a timeout, and reads back what it wrote. |
| `js/macros.js`, `js/keycodes.js`, `js/layout.js` | Macro steps, key names and where each key sits. |
| `js/backup.js` | Backup files: make, check, compare, restore. |
| `js/webhid-transport.js`, `js/demo-transport.js` | The real keyboard and the simulated one. |
| `js/ui/` | The three tabs. |

Plain JavaScript modules, no framework, nothing compiled. What you read here is what your browser runs.

## Run it yourself

Needs Node 24 or newer.

```sh
npm start              # then open http://127.0.0.1:4767 (add ?demo for the simulated keyboard)
npm test               # unit tests, no keyboard needed
npm install            # only for the next line
npm run check:device   # reads a real keyboard over USB and stores nothing on it
```

On Windows you can double-click `start.bat` instead of `npm start`.

Found a bug? [Open an issue](https://github.com/parsanaji/keytint/issues) and say which browser you use. Look through a backup file before you attach it: it contains your macros.

## The serious bit

KeyTint is a hobby project. It is not affiliated with ZUOYA, VIA or QMK, and it comes with no warranty. Released under the [MIT license](LICENSE).
