<p align="center"><img src="steamdeck/art/banner.png" alt="SleepyGreenlight: Xbox remote play for Steam Deck" width="100%"></p>

**Play your home Xbox on your Steam Deck, put the Deck to sleep whenever you like, and pick up where you left off when it wakes.**

SleepyGreenlight is an unofficial fork of [Greenlight](https://github.com/unknownskl/greenlight), the open-source Xbox streaming app by UnknownSKL. It adds what was missing to make it feel at home on a Steam Deck:

- 💤 **Reconnects by itself.** After sleep or a Wi-Fi drop, the stream comes back without you touching anything.
- 🎮 **Works with the controller.** Move through the menus and pop-ups with the D-pad or left stick.
- 🖱️ **Trackpad as a mouse, always on.** No need to hold the STEAM button. Press the right trackpad to click.
- 🖼️ **Looks right in your library.** The installer adds it to Steam with artwork and a controller layout.

> Tested on a real Steam Deck: reconnecting after a short sleep and after a Wi-Fi drop. A whole night of sleep has not been tested yet.

<img src="steamdeck/screenshots/library.jpg" alt="SleepyGreenlight in the Steam library in Gaming Mode, with its own artwork">

| Home | Reconnecting | Pop-ups work with the controller |
|---|---|---|
| <img src="steamdeck/screenshots/home.jpg" alt="The list of consoles, with Start Stream selected by the controller"> | <img src="steamdeck/screenshots/reconnecting.jpg" alt="Connection lost. Reconnecting (attempt 1)"> | <img src="steamdeck/screenshots/dialog.jpg" alt="A pop-up asking whether to quit"> |

<sub>Screenshots use made-up sample data, including the battery level and play time.</sub>

## Install

**Before you start:** on your Xbox, open *Settings > Devices & connections > Remote features* and turn on remote features.

1. On the Deck, press **STEAM**, then choose **Power > Switch to Desktop**.
2. Open this page in the Deck's browser and download **[Install-SleepyGreenlight.desktop](https://github.com/KrizzleTech/SleepyGreenlight/releases/latest/download/Install-SleepyGreenlight.desktop)**.
3. **Do not open the file from the browser.** Open the file manager (the folder icon in the taskbar), go to **Downloads** and double-click the file there. If the Deck asks whether to run it, choose **Execute** or **Continue**.
4. When it says *Done!*, go back with **Return to Gaming Mode**. SleepyGreenlight is in your library under **Non-Steam**.

No password is needed. Steam closes and restarts by itself during the install.

<details>
<summary>It asks me to choose an application, the file ends in <code>.download</code>, or nothing happens</summary>

**It asks to choose an application:** the file was opened from the browser. Choose **Cancel**, and open it from **Downloads** in the file manager instead.

**It ends in `.download`:** some browsers add this to the name. Rename the file so that it ends in `.desktop` and try again.

**Nothing happens:** open **Konsole** from the application menu and paste this line:

```bash
curl -fsSL https://github.com/KrizzleTech/SleepyGreenlight/releases/latest/download/install.sh | bash
```

</details>

### First start

You sign in on your phone or computer, so there is nothing to type on the Deck:

1. Open SleepyGreenlight. A message with a short code appears.
2. On your phone or computer, open **[microsoft.com/link](https://www.microsoft.com/link)** and enter the code.
3. Sign in with the Microsoft account that you use on your Xbox.
4. Back on the Deck, close the message: move the mouse to **Ok** with the right trackpad and press the trackpad. Your Xbox appears after a moment.

You do this once. SleepyGreenlight keeps its own settings, so it is needed even if you already use Greenlight.

### Update

In Desktop Mode, double-click the same file again. Your settings, sign-in and controller layout stay as they are.

### Uninstall

In Desktop Mode, right-click SleepyGreenlight in the application menu and choose **Uninstall**. Or run this in Konsole:

```bash
~/.local/share/SleepyGreenlight/install.sh uninstall
```

Your settings and sign-in stay in `~/.config/SleepyGreenlight`. Delete that folder to remove them too.

## Controls

| Where | Control | What it does |
|---|---|---|
| Menus | D-pad or left stick | Move |
| Menus | **A** / **B** | Select / go back |
| Anywhere | Right trackpad | Move the mouse, press to click |
| While loading or reconnecting | **B** | Stop and go back to the list of consoles |
| In a game | Everything else | Goes to your Xbox |

To end a stream, move the mouse with the right trackpad and click **End Stream** at the top left.

## Good to know

- Only streams from **your own Xbox** reconnect. Cloud games (xCloud) work as they do in Greenlight.
- After waking up, it waits up to 2 minutes for the network and tries up to 6 times. If the Xbox has shut down in the meantime, start the stream again yourself.
- If you end the stream, or the Xbox ends it, it stays ended.
- It was made for and tested on a Steam Deck. For Windows, macOS and other devices, use the original [Greenlight](https://github.com/unknownskl/greenlight).

## Troubleshooting

| Problem | Try this |
|---|---|
| My Xbox is not in the list | Turn on remote features on the Xbox, and sign in with the same Microsoft account. |
| The right trackpad does not click | In the library, open SleepyGreenlight, select the controller icon and choose the layout **SleepyGreenlight**. |
| It is not in my library | Look under **Non-Steam**. If several people use the Deck, sign in to Steam as yourself first, then run the installer again. |
| The artwork is missing | Restart the Deck, or run the installer again. |
| Something else | [Open an issue here](https://github.com/KrizzleTech/SleepyGreenlight/issues). Please do not report problems of this fork to the Greenlight project. |

## What the installer changes

It only writes to your home folder, and it leaves an existing Greenlight alone:

- the app in `~/.local/share/SleepyGreenlight`, and an entry in the application menu
- one entry with artwork in your Steam library (`shortcuts.vdf`)
- one controller layout, for this app only

The two Steam files it edits are backed up next to the originals, with the ending `.backup-sleepygreenlight`. Downloads are checked against their checksums. The code is in [`steamdeck/`](steamdeck).

## For developers

`main-v2` follows the original Greenlight. The features are separate commits in `packages/desktop`, so they are easy to compare or to offer to the original project. Everything about the Deck package is in `steamdeck/`.

```bash
yarn install
yarn desktop dev                          # run the app
node --test packages/desktop/tests/*.test.ts
python3 -m unittest discover steamdeck    # test the installer
```

To make a release, set the version in `packages/desktop/package.json` and push a tag with the same version, like `v1.0.0`. GitHub Actions tests, builds and publishes it.

## Credits

- **[UnknownSKL](https://github.com/unknownskl) and the Greenlight contributors** made Greenlight. Nearly all of the app is their work. If you like it, [support the original project](https://github.com/sponsors/unknownskl).
- **[iu5gal](https://github.com/iu5gal)** wrote the fix that refreshes expired Xbox sign-ins ([unknownskl/greenlight#1765](https://github.com/unknownskl/greenlight/pull/1765)), included here.
- **[Claude](https://claude.com/claude-code)**, the AI by Anthropic, wrote the changes in this fork: the reconnecting, the controller support, the installer, the tests, the artwork and this page.
- **[KrizzleTech](https://github.com/KrizzleTech)** had the idea, directed the work and tested it on a real Steam Deck.

The artwork uses the font [Barlow](https://github.com/jpt/barlow) (SIL Open Font License).

## License

[MIT](LICENSE), the same as Greenlight.

SleepyGreenlight is not affiliated with, endorsed by or connected to Microsoft, Xbox, Valve or Anthropic. Xbox and Steam Deck are trademarks of their owners.
