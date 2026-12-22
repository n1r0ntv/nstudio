import unittest
from unittest.mock import patch
import integrations as x


class XPublishTests(unittest.TestCase):
    def test_x_channels_are_listed(self):
        rows = [{'id': 'x1', 'name': 'n', 'service': 'twitter'}, {'id': 'l', 'name': 'n', 'service': 'linkedin'}]
        with patch.dict(x.STATE), patch.object(x, 'graphql', side_effect=[{'account': {'organizations': [{'id': 'o'}]}}, {'channels': rows}]):
            self.assertEqual([c['id'] for c in x.connect('test-key-123')], ['x1'])

    def test_all_four_platforms_and_plain_x_post(self):
        channels = {k: {'org': 'o', 'service': k} for k in ('tiktok', 'instagram', 'youtube', 'twitter')}
        with patch.dict(x.STATE, key='test-key', channels=channels, asset={'id': 'a', 'org': 'o'}), \
             patch.object(x, 'graphql', return_value={'createPost': {'post': {'id': 'mock'}}}) as q:
            result = x.publish({'assetId': 'a', 'mode': 'shareNow', 'channels': list(channels), 'title': 'T',
                                'thumbnailOffset': 500, 'channelText': {'twitter': 'hello X'}})
        self.assertTrue(all(r['ok'] for r in result))
        item = q.call_args_list[3].args[1]['input']
        self.assertEqual((item['channelId'], item['text']), ('twitter', 'hello X'))
        # X has no custom cover or per-platform options.
        self.assertNotIn('metadata', item)
        self.assertNotIn('metadata', item['assets'][0]['video'])


if __name__ == '__main__':
    unittest.main()
