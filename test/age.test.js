const test = require('node:test'), assert = require('node:assert'), {age} = require('../age.js');
const now = new Date(2026, 11, 26), t = (b, d, want) => test(`${b} bis ${d || 'heute'}`, () => { const a = age(b, d, now); assert.equal(a && (a.about ? 'ca. ' : '') + a.years, want); });
t('26.12.1986', '', '40'); t('27.12.1986', '', '39'); t('1.1.1986', '', '40'); t('1986-03-14', '', '40'); t('1986', '', 'ca. 40'); t('12/1986', '', 'ca. 40'); t('3/1986', '', '40');
t('14.3.1927', '13.3.2004', '76'); t('14.3.1927', '14.3.2004', '77'); t('1927', '2004', 'ca. 77'); t('um 1880', '1.2.1950', 'ca. 70'); t('26.12.2026', '', '0');
t('1883', '', null); t('1883', '1995', 'ca. 112'); t('1950', 'ja', null); t('', '1990', null); t('1950', '1940', null); t('2030', '', null); t('Sommer', '', null);
