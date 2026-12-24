// The CSS.escape algorithm, so that parsed source and the live page build identical selectors.
export function escapeIdentifier(value: string): string {
  let result = ''
  const characters = [...value]
  characters.forEach((character, index) => {
    const code = character.codePointAt(0)!
    if (code === 0) result += '\uFFFD'
    else if (code < 0x20 || code === 0x7f || (code >= 0x30 && code <= 0x39 && (index === 0 || (index === 1 && characters[0] === '-')))) {
      result += '\\' + code.toString(16) + ' '
    } else if (character === '-' && characters.length === 1) result += '\\-'
    else if (code >= 0x80 || /[\w-]/.test(character)) result += character
    else result += '\\' + character
  })
  return result
}

export const idSelector = (id: string) => '#' + escapeIdentifier(id)
