// Saves a Blob as a file via a temporary <a download> link
export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  // Revoke later – some browsers start reading the blob only after click() returns
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
