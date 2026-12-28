import { supabase } from './supabase'

// Réduit l'image (512 px max) avant l'envoi : logo net, fichier léger
function resize(file, max = 512) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
      c.toBlob((b) => (b ? resolve({ blob: b, type }) : reject(new Error('Image illisible'))), type, 0.9)
      URL.revokeObjectURL(img.src)
    }
    img.onerror = () => reject(new Error('Image illisible'))
    img.src = URL.createObjectURL(file)
  })
}

/** Message d'erreur si le fichier ne convient pas, sinon null */
export function logoProblem(file) {
  if (!['image/png', 'image/jpeg'].includes(file.type)) return 'Choisis une image PNG ou JPEG'
  if (file.size > 10 * 1024 * 1024) return 'Image trop lourde (10 Mo maximum)'
  return null
}

async function dropOld(boxId, url) {
  const old = (url || '').split('/box-logos/')[1]
  if (old && old.startsWith(boxId + '/')) await supabase.storage.from('box-logos').remove([old])
}

export async function uploadLogo(boxId, file, oldUrl) {
  const { blob, type } = await resize(file)
  const path = boxId + '/logo-' + Date.now() + (type === 'image/png' ? '.png' : '.jpg')
  const { error } = await supabase.storage.from('box-logos').upload(path, blob, { contentType: type, upsert: true })
  if (error) throw error
  const { data } = supabase.storage.from('box-logos').getPublicUrl(path)
  const { error: e2 } = await supabase.from('boxes').update({ logo_url: data.publicUrl }).eq('id', boxId)
  if (e2) throw e2
  await dropOld(boxId, oldUrl)
  return data.publicUrl
}

export async function removeLogo(boxId, oldUrl) {
  const { error } = await supabase.from('boxes').update({ logo_url: null }).eq('id', boxId)
  if (error) throw error
  await dropOld(boxId, oldUrl)
}
