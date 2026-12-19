const fs = require('fs')
// Guarda un JSON primero en un .tmp y luego lo cambia por el bueno: si la compu se apaga o la app se cierra a
// medio guardar, queda el de antes completo (no uno cortado, que se perdía entero)
module.exports = function saveJson(file, data) {
  fs.writeFileSync(file + '.tmp', JSON.stringify(data))
  fs.renameSync(file + '.tmp', file)
}
