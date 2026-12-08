import assert from "node:assert/strict"
import { PassThrough } from "node:stream"
import test from "node:test"
import type { ReadStream } from "node:tty"
import { probeKittyGraphics } from "./graphics.ts"

const imageOk = "\x1b_Gi=312459;OK\x1b\\"
const attributes = "\x1b[?62;22c"

async function probe(chunks: string[]) {
  const input = Object.assign(new PassThrough(), {
    isRaw: false,
    setRawMode(raw: boolean) {
      this.isRaw = raw
    },
  })
  const output = new PassThrough()
  output.on("data", () => {
    for (const chunk of chunks) input.write(chunk)
  })
  const supported = await probeKittyGraphics(input as unknown as ReadStream, output)
  assert.equal(input.isRaw, false)
  return { supported, input: input.read()?.toString() ?? "" }
}

test("graphics detection preserves startup input around split replies", async () => {
  const features = "\x1b_GU=1,e=T,i=312460;OK\x1b\\"
  const result = await probe(["h", imageOk.slice(0, 12), imageOk.slice(12), features, attributes, "é"])
  assert.deepEqual(result, { supported: true, input: "hé" })
})

test("graphics detection accepts a legacy Kitty reply", async () => {
  const result = await probe([imageOk, "\x1b_Gi=312460;EINVAL: dimensions required\x1b\\", attributes])
  assert.deepEqual(result, { supported: true, input: "" })
})

test("graphics detection falls back when the terminal reports no placeholders", async () => {
  const result = await probe([imageOk, "\x1b_Gi=312460,e=T;OK\x1b\\", attributes])
  assert.deepEqual(result, { supported: false, input: "" })
})

test("graphics detection falls back on a device attributes reply alone", async () => {
  assert.deepEqual(await probe([attributes]), { supported: false, input: "" })
})

test("graphics detection times out without terminal replies", async () => {
  assert.deepEqual(await probe(["q"]), { supported: false, input: "q" })
})
