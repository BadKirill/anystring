import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { join } from 'node:path'
import { parseReport, validReport, profileRounds } from './deviceProfile.ts'

async function readProfile() {
  const end = Date.now() + 30000 + profileRounds(process.env.PROFILE_ROUNDS) * 2000
  while (Date.now() < end) {
    await sleep(1000)
    for (const file of ['profile.log', 'error.log']) {
      const data = existsSync(file)
        ? parseReport(readFileSync(file, 'utf8'), process.env.PROFILE_RUN)
        : null
      if (data) return data
    }
  }
  throw new Error('No simulator profile before timeout')
}
const data = await readProfile()
writeFileSync(
  join(process.argv[2], 'coverage/profile/ios.json'),
  JSON.stringify(data, null, 2) + '\n',
)
console.log(JSON.stringify(data))
if (!validReport(data)) throw new Error('Invalid simulator profile')
