import type { ReadStream, WriteStream } from "node:tty"

const queryId = 312459
const reply = /\x1b_Gi=312459(?:,[^;\x1b]*)?;([^\x1b]*)\x1b\\/

/** Orca can change its image support while a shell is open. Ask its active viewer. */
export async function probeOrcaGraphics(input: ReadStream, output: WriteStream) {
  const wasRaw = input.isRaw
  const chunks: Buffer[] = []
  let supported = false
  let timer: NodeJS.Timeout | undefined
  let finish: () => void = () => {}
  const receive = (chunk: Buffer) => {
    chunks.push(chunk)
    const response = reply.exec(Buffer.concat(chunks).toString("latin1"))
    if (response) {
      supported = response[1] === "OK"
      finish()
    }
  }
  try {
    input.setRawMode(true)
    input.on("data", receive)
    await new Promise<void>((resolve) => {
      finish = resolve
      timer = setTimeout(resolve, 180)
      output.write(`\x1b_Gi=${queryId},a=q,t=d,f=24,s=1,v=1;AAAA\x1b\\`)
    })
  } finally {
    clearTimeout(timer)
    input.off("data", receive)
    input.pause()
    input.setRawMode(wasRaw)
    // Put keystrokes typed during startup back into the SDK's input stream.
    const pending = Buffer.concat(chunks).toString("latin1").replace(reply, "")
    if (pending) input.unshift(Buffer.from(pending, "latin1"))
  }
  return supported
}
