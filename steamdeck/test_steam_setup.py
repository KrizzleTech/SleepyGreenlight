"""Run with: python3 -m unittest discover steamdeck"""
import os
import struct
import tempfile
import unittest

import steam_setup as setup

TEMPLATE = '''"controller_mappings"
{
\t"version" "3"
\t"group"
\t{
\t\t"id"\t\t"2"
\t\t"mode"\t\t"joystick_move"
\t\t"binding"\t\t"xinput_button JOYSTICK_RIGHT"
\t}
\t"group"
\t{
\t\t"id"\t\t"12"
\t\t"mode"\t\t"absolute_mouse"
\t\t"binding"\t\t"xinput_button JOYSTICK_RIGHT"
\t}
\t"preset"
\t{
\t}
}
'''
OTHER = [(setup.INT32, b'appid', b'\x01\x02\x03\x84'), (setup.STRING, b'AppName', 'Spiel \u00fc'.encode()), (setup.STRING, b'Exe', b'"/usr/bin/game"'),
         (setup.INT32, b'IsHidden', b'\x01\0\0\0'), (setup.MAP, b'tags', [(setup.STRING, b'0', b'favorite')])]
CONFIGSET = '"controller_config"\n{\n\t"220"\n\t{\n\t\t"autosave"\t\t"1"\n\t}\n}\n'


class SteamSetupTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.steam = os.path.join(folder.name, 'Steam')
        self.app = os.path.join(folder.name, 'SleepyGreenlight')
        self.config = os.path.join(self.steam, 'userdata', '1001', 'config')
        self.shortcuts = os.path.join(self.config, 'shortcuts.vdf')
        os.makedirs(self.config)
        os.makedirs(os.path.join(self.app, 'art'))
        for name in setup.ARTWORK:
            self.write(os.path.join(self.app, 'art', name), name)
        self.write(os.path.join(self.steam, 'controller_base', 'templates', 'controller_neptune_gamepad+mouse.vdf'), TEMPLATE)

    def write(self, path, text):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'wb') as file:
            file.write(text if isinstance(text, bytes) else text.encode())

    def read(self, path):
        with open(path, 'rb') as file:
            return file.read()

    def test_keeps_other_games_unchanged(self):
        setup.save_shortcuts(self.shortcuts, [OTHER])
        before = self.read(self.shortcuts)
        setup.install(self.steam, self.app)
        entries = setup.load_shortcuts(self.shortcuts)
        self.assertEqual(entries[0], OTHER)
        self.assertEqual(len(entries), 2)
        self.assertEqual(self.read(self.shortcuts + '.backup-sleepygreenlight'), before)
        setup.uninstall(self.steam)
        self.assertEqual(self.read(self.shortcuts), before)

    def test_first_shortcut_and_artwork(self):
        setup.install(self.steam, self.app)
        entry, = setup.load_shortcuts(self.shortcuts)
        appid = struct.unpack('<I', setup.get(entry, b'appid'))[0]
        self.assertGreaterEqual(appid, 0x80000000)
        self.assertEqual(sorted(os.listdir(os.path.join(self.config, 'grid'))), sorted('%d%s' % (appid, suffix) for suffix in setup.ARTWORK.values()))
        setup.uninstall(self.steam)
        self.assertEqual(os.listdir(os.path.join(self.config, 'grid')), [])

    def test_update_does_not_add_a_second_entry(self):
        setup.install(self.steam, self.app)
        first = setup.load_shortcuts(self.shortcuts)
        setup.install(self.steam, self.app)
        self.assertEqual(setup.load_shortcuts(self.shortcuts), first)

    def test_stops_at_an_unknown_format(self):
        for data in (b'\0shortcuts\0\x05what\0\x08\x08', b'something else', b'\0shortcuts\0\0000\0\x02appid\0\1'):
            self.write(self.shortcuts, data)
            with self.assertRaises((ValueError, IndexError)):
                setup.install(self.steam, self.app)
            self.assertEqual(self.read(self.shortcuts), data)

    def test_layout_clicks_with_the_trackpad(self):
        configset, target = setup.layout_paths(self.steam, '1001')
        self.write(configset, CONFIGSET)
        setup.install(self.steam, self.app)
        layout = self.read(target).decode()
        self.assertEqual(layout.count('mouse_button LEFT'), 1)
        self.assertEqual(layout.count('xinput_button JOYSTICK_RIGHT'), 1)
        self.assertIn('"sleepygreenlight"', self.read(configset).decode())
        self.write(target, 'changed by the user')
        setup.install(self.steam, self.app)
        self.assertEqual(self.read(target), b'changed by the user')
        setup.uninstall(self.steam)
        self.assertEqual(self.read(configset).decode(), CONFIGSET)

    def test_uses_the_account_that_signed_in_last(self):
        os.makedirs(os.path.join(self.steam, 'userdata', '1002', 'config'))
        user = '\t"%d"\n\t{\n\t\t"timestamp"\t\t"%d"\n\t}\n'
        self.write(os.path.join(self.steam, 'config', 'loginusers.vdf'),
                   '"users"\n{\n' + user % (setup.STEAMID64_BASE + 1001, 50) + user % (setup.STEAMID64_BASE + 1002, 60) + '}\n')
        self.assertEqual(setup.find_account(self.steam), '1002')


if __name__ == '__main__':
    unittest.main()
