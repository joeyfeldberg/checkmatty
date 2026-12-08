import type { ReadStream, WriteStream } from "node:tty"

const queryId = 312459
const featureId = 312460
const graphicsReply = /\x1b_G([^;\x1b]*);([^\x1b]*)\x1b\\/g
const deviceAttributes = /\x1b\[\??[0-9;]*c/
const query = `\x1b_Gi=${queryId},a=q,t=d,f=24,s=1,v=1;AAAA\x1b\\`
  + `\x1b_Gi=${featureId},a=q,e=T,U=1\x1b\\\x1b[c`

/** Ask the terminal about inline images and the placements used by the SDK. */
export async function probeKittyGraphics(input: ReadStream, output: Pick<WriteStream, "write">) {
  const wasRaw = input.isRaw
  let received = ""
  let timer: NodeJS.Timeout | undefined
  let finish: () => void = () => {}
  const receive = (chunk: Buffer) => {
    received += chunk.toString("latin1")
    // The attributes reply arrives after any graphics replies to this batch.
    if (deviceAttributes.test(received)) finish()
  }
  let supported = false
  let placeholders: boolean | undefined
  try {
    input.setRawMode(true)
    await new Promise<void>((resolve) => {
      finish = resolve
      timer = setTimeout(resolve, 250)
      input.on("data", receive)
      output.write(query)
    })
  } finally {
    clearTimeout(timer)
    input.off("data", receive)
    input.pause()
    input.setRawMode(wasRaw)
    // Put keystrokes typed during startup back into the SDK's input stream.
    const pending = received.replace(graphicsReply, (sequence, keys: string, status: string) => {
      const parameters = keys.split(",")
      if (parameters.includes(`i=${queryId}`)) {
        supported = status === "OK"
      } else if (parameters.includes(`i=${featureId}`)) {
        // Older implementations may treat the feature request as an image query.
        if (parameters.includes("e=T")) placeholders = status === "OK" && parameters.includes("U=1")
      } else {
        return sequence
      }
      return ""
    }).replace(deviceAttributes, "")
    if (pending) input.unshift(Buffer.from(pending, "latin1"))
  }
  return supported && placeholders !== false
}
