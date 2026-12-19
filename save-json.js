const fs = require('fs')
// Guarda un JSON primero en un .tmp y luego lo cambia por el bueno: si la compu se apaga o la app se cierra a
// medio guardar, queda el de antes completo (no uno cortado, que se perdía entero)
// Sólo tu usuario lo puede leer (0600): ahí van tus llaves de Gemini y Last.fm, tus letras y lo que escuchas
module.exports = function saveJson(file, data) {
  fs.writeFileSync(file + '.tmp', JSON.stringify(data), { mode: 0o600 })
  fs.renameSync(file + '.tmp', file)
}
