import { readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'vite'
import { profileRounds } from './deviceProfile.ts'

const rounds = profileRounds(process.env.PROFILE_ROUNDS)
const dir = process.argv[2]
const index = join(dir, 'index.html')
await build({
  configFile: false,
  publicDir: false,
  define: {
    PROFILE_ROUNDS: String(rounds),
    PROFILE_RUN: JSON.stringify(process.env.PROFILE_RUN),
  },
  build: {
    lib: {
      entry: 'scripts/profilePage.ts',
      name: 'deviceProfile',
      formats: ['iife'],
      fileName: () => 'profile.js',
    },
    outDir: dir,
    emptyOutDir: false,
  },
})
const html = readFileSync(index, 'utf8')
writeFileSync(index, html.replace('<head>', '<head><script src="./profile.js"></script>'))
copyFileSync(
  'fixtures/recorded-strings/guitar-e2_vl4_rr1_1.wav',
  join(dir, 'profile-e.wav'),
)
copyFileSync(
  'fixtures/recorded-strings/guitar-a2_vl3_rr1_1.wav',
  join(dir, 'profile-a.wav'),
)
