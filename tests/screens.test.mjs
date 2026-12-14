import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sheet } from '../checks/screens.mjs';

test('review sheet lists shots and escapes URLs', () => {
  const html = sheet([{ file: '1-phone.png', size: 'phone', url: 'https://x.test/?a="<b>' }]);
  assert.ok(html.includes('1-phone.png'));
  assert.ok(!html.includes('<b>'));
});
