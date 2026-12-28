import unittest

from demo import label


class DemoTest(unittest.TestCase):
    def test_label(self):
        self.assertEqual(label("  Cliff "), "Cliff")
