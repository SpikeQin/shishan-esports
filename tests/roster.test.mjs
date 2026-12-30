import test from 'node:test'
import assert from 'node:assert/strict'
import {studentLogins} from '../db/demo-accounts.mjs'
import {initialTeams,studentNumbers} from '../db/rosters-2026.mjs'

test('the six application logins match the ordered team roster',()=>{
 const names=initialTeams[0].players
 const logins=studentLogins(true)
 assert.equal(names.length,6)
 assert.equal(new Set(logins).size,6)
 assert.ok(names.every((name,i)=>studentNumbers[name]===logins[i]&&/^\d{6,20}$/.test(logins[i])))
})

test('regression tests use separate login aliases',()=>{
 assert.deepEqual(studentLogins(false),['ss01','ss02','ss03','ss04','ss05','ss06'])
})
