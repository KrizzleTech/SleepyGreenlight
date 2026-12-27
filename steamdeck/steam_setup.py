#!/usr/bin/env python3
"""Adds SleepyGreenlight to Steam as a non-Steam game, with artwork and a controller layout, or removes it again.

Steam must not be running: it keeps these files in memory and writes them when it exits.
Only the SleepyGreenlight entries are touched. Every file is backed up before it is changed.
"""
import argparse
import os
import re
import shutil
import struct
import sys
import time
import zlib

NAME = 'SleepyGreenlight'
KEY = NAME.lower()
ARTWORK = {'wide.png': '.png', 'portrait.png': 'p.png', 'hero.png': '_hero.png', 'logo.png': '_logo.png'}
STEAMID64_BASE = 76561197960265728


# Binary VDF (shortcuts.vdf). Values are kept as (type, name, value), so unknown fields survive unchanged.

MAP, STRING, INT32, UINT64, END = 0, 1, 2, 7, 8


def read_map(data, pos):
    items = []
    while data[pos] != END:
        kind = data[pos]
        end = data.index(b'\0', pos + 1)
        name, pos = data[pos + 1:end], end + 1
        if kind == MAP:
            value, pos = read_map(data, pos)
        elif kind == STRING:
            end = data.index(b'\0', pos)
            value, pos = data[pos:end], end + 1
        elif kind in (INT32, UINT64):
            size = 4 if kind == INT32 else 8
            value, pos = data[pos:pos + size], pos + size
        else:
            raise ValueError('unknown field type %d' % kind)
        items.append((kind, name, value))
    return items, pos + 1


def write_map(items):
    out = b''
    for kind, name, value in items:
        out += bytes([kind]) + name + b'\0'
        out += write_map(value) if kind == MAP else value + (b'\0' if kind == STRING else b'')
    return out + bytes([END])


def load_shortcuts(path):
    if not os.path.exists(path) or os.path.getsize(path) == 0:
        return []
    with open(path, 'rb') as file:
        data = file.read()
    root, _ = read_map(data, 0)
    # Never write a file that is not fully understood
    if write_map(root) != data or len(root) != 1 or root[0][1].lower() != b'shortcuts':
        raise ValueError('%s has an unexpected format, nothing was changed' % path)
    return [value for _, _, value in root[0][2]]


def save_shortcuts(path, entries):
    items = [(MAP, str(index).encode(), entry) for index, entry in enumerate(entries)]
    write_file(path, write_map([(MAP, b'shortcuts', items)]))


def get(entry, field):
    return next((value for _, name, value in entry if name.lower() == field.lower()), None)


def put(entry, kind, field, value):
    for index, (_, name, _) in enumerate(entry):
        if name.lower() == field.lower():
            entry[index] = (kind, name, value)
            return
    entry.append((kind, field, value))


def is_ours(entry):
    return get(entry, b'AppName') == NAME.encode()


def number(value):
    return struct.pack('<I', value)


# Files

def write_file(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if os.path.exists(path):
        shutil.copy2(path, '%s.backup-%s' % (path, KEY))
    temporary = path + '.tmp-' + KEY
    with open(temporary, 'wb') as file:
        file.write(data)
    if os.path.exists(path):
        shutil.copymode(path, temporary)
    os.replace(temporary, path)


def find_account(steam):
    """The folder name in userdata of the account that used Steam last."""
    userdata = os.path.join(steam, 'userdata')
    accounts = [name for name in os.listdir(userdata) if name.isdigit() and name != '0'] if os.path.isdir(userdata) else []
    if len(accounts) == 1:
        return accounts[0]

    users = []
    try:
        with open(os.path.join(steam, 'config', 'loginusers.vdf'), encoding='utf-8', errors='replace') as file:
            text = file.read()
        for steamid, body in re.findall(r'"(\d{17})"\s*\{(.*?)\n\t\}', text, re.S):
            recent = re.search(r'"MostRecent"\s*"1"', body, re.I) is not None
            timestamp = re.search(r'"timestamp"\s*"(\d+)"', body, re.I)
            users.append((recent, int(timestamp.group(1)) if timestamp else 0, str(int(steamid) - STEAMID64_BASE)))
    except OSError:
        pass

    for _, _, account in sorted(users, reverse=True):
        if account in accounts:
            return account
    raise SystemExit('No Steam account was found. Start Steam and sign in once, then try again.')


# Controller layout: Steam's own "Gamepad with Mouse Trackpad", but pressing the right trackpad is a mouse click

def make_layout(steam, target):
    template = os.path.join(steam, 'controller_base', 'templates', 'controller_neptune_gamepad+mouse.vdf')
    try:
        with open(template, encoding='utf-8-sig') as file:
            text = file.read()
    except OSError:
        return None

    parts = re.split(r'(?m)^(?=\t"(?:group|preset)")', text[text.find('\t"group"'):])
    for index, part in enumerate(parts):
        if re.match(r'\t"group"\s*\{\s*"id"\s+"\d+"\s+"mode"\s+"absolute_mouse"', part) and part.count('xinput_button JOYSTICK_RIGHT') == 1:
            parts[index] = part.replace('xinput_button JOYSTICK_RIGHT', 'mouse_button LEFT')
            break
    else:
        return None

    header = [('version', '3'), ('revision', '1'), ('title', NAME), ('description', 'Gamepad with mouse trackpad. Press the right trackpad to click.'),
              ('progenitor', 'template://controller_neptune_gamepad+mouse.vdf'), ('url', 'autosave://' + target), ('export_type', 'unknown'),
              ('controller_type', 'controller_neptune'), ('major_revision', '0'), ('minor_revision', '0'), ('Timestamp', '0')]
    return '"controller_mappings"\n{\n' + ''.join('\t"%s"\t\t"%s"\n' % item for item in header) + ''.join(parts)


def layout_paths(steam, account):
    folder = os.path.join(steam, 'steamapps', 'common', 'Steam Controller Configs', account, 'config')
    return os.path.join(folder, 'configset_controller_neptune.vdf'), os.path.join(folder, KEY, 'controller_neptune.vdf')


ENTRY = re.compile(r'\t"%s"\n\t\{.*?\n\t\}\n' % KEY, re.S)


def install_layout(steam, account):
    configset, target = layout_paths(steam, account)
    text = '"controller_config"\n{\n}\n'
    if os.path.exists(configset):
        with open(configset, encoding='utf-8') as file:
            text = file.read()
    if ENTRY.search(text):
        return 'kept your controller layout'

    layout = make_layout(steam, target)
    if layout is None:
        return 'controller layout skipped: this version of Steam has a different template'

    end = text.rstrip().rindex('}')
    write_file(target, layout.encode())
    write_file(configset, (text[:end] + '\t"%s"\n\t{\n\t\t"autosave"\t\t"1"\n\t}\n' % KEY + text[end:]).encode())
    return 'added the controller layout'


def remove_layout(steam, account):
    configset, target = layout_paths(steam, account)
    if os.path.exists(configset):
        with open(configset, encoding='utf-8') as file:
            text = file.read()
        if ENTRY.search(text):
            write_file(configset, ENTRY.sub('', text).encode())
    shutil.rmtree(os.path.dirname(target), ignore_errors=True)


def install(steam, app_dir):
    account = find_account(steam)
    config = os.path.join(steam, 'userdata', account, 'config')
    path = os.path.join(config, 'shortcuts.vdf')
    executable = '"%s"' % os.path.join(app_dir, 'SleepyGreenlight.AppImage')

    entries = load_shortcuts(path)
    entry = next((item for item in entries if is_ours(item)), None)
    is_new = entry is None
    if is_new:
        appid = zlib.crc32((executable + NAME).encode()) | 0x80000000
        entry = [(INT32, b'appid', number(appid))]
        entries.append(entry)
        for field in (b'AppName', b'Exe', b'StartDir', b'icon', b'ShortcutPath', b'LaunchOptions'):
            put(entry, STRING, field, b'')
        for field, value in ((b'IsHidden', 0), (b'AllowDesktopConfig', 1), (b'AllowOverlay', 1), (b'OpenVR', 0), (b'Devkit', 0)):
            put(entry, INT32, field, number(value))
        put(entry, STRING, b'DevkitGameID', b'')
        put(entry, INT32, b'DevkitOverrideAppID', number(0))
        put(entry, INT32, b'LastPlayTime', number(int(time.time())))
        put(entry, STRING, b'FlatpakAppID', b'')
        put(entry, MAP, b'tags', [])

    put(entry, STRING, b'AppName', NAME.encode())
    put(entry, STRING, b'Exe', executable.encode())
    put(entry, STRING, b'StartDir', ('"%s/"' % app_dir).encode())
    put(entry, STRING, b'icon', os.path.join(app_dir, 'art', 'icon.png').encode())
    put(entry, STRING, b'ShortcutPath', b'')
    save_shortcuts(path, entries)
    print('  - ' + ('added to your Steam library' if is_new else 'updated the entry in your Steam library'))

    appid = struct.unpack('<I', get(entry, b'appid'))[0]
    os.makedirs(os.path.join(config, 'grid'), exist_ok=True)
    for source, suffix in ARTWORK.items():
        shutil.copyfile(os.path.join(app_dir, 'art', source), os.path.join(config, 'grid', '%d%s' % (appid, suffix)))
    print('  - added the artwork')
    print('  - ' + install_layout(steam, account))


def uninstall(steam):
    userdata = os.path.join(steam, 'userdata')
    for account in os.listdir(userdata) if os.path.isdir(userdata) else []:
        config = os.path.join(userdata, account, 'config')
        path = os.path.join(config, 'shortcuts.vdf')
        entries = load_shortcuts(path)
        ours = [entry for entry in entries if is_ours(entry)]
        if ours:
            save_shortcuts(path, [entry for entry in entries if not is_ours(entry)])
            for entry in ours:
                appid = struct.unpack('<I', get(entry, b'appid'))[0]
                for suffix in ARTWORK.values():
                    image = os.path.join(config, 'grid', '%d%s' % (appid, suffix))
                    if os.path.exists(image):
                        os.remove(image)
            remove_layout(steam, account)
            print('  - removed from your Steam library')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['install', 'uninstall'])
    parser.add_argument('--steam', required=True, help='folder of Steam')
    parser.add_argument('--app-dir', required=True, help='folder of SleepyGreenlight')
    args = parser.parse_args()

    try:
        if args.action == 'install':
            install(args.steam, args.app_dir)
        else:
            uninstall(args.steam)
    except (ValueError, IndexError) as error:
        sys.exit('Could not read the files of Steam: %s' % error)


if __name__ == '__main__':
    main()
