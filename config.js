// Konfigurasi utama bot. Default lain ada di lib/config-defaults.js.
const defaults = require('./lib/config-defaults');

module.exports = {
  ...defaults,
  botName: 'Nero-MD',
  ownerName: 'Owner',
  prefix: '.',
  owners: [],
  botNumber: '',
  footer: 'Nero-MD • ketik .menu untuk daftar fitur',
};
