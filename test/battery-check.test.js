/**
 * The agent core's battery check on Windows (agents/modules_meshcore/computer-identifiers.js).
 *
 * The core runs it at every load, on the agent's only thread. It must not call anything that
 * can wait forever: a PowerShell that did not end left devices hanging (17tkuw601pv).
 *
 * No datastore is needed, so it runs directly: node --test test/battery-check.test.js
 */

'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const MESH_DIR = process.env.MC_SRC || path.join(__dirname, '..');
const SOURCE = fs.readFileSync(path.join(MESH_DIR, 'agents/modules_meshcore/computer-identifiers.js'), 'utf8');
const NO_BATTERY = 128; // BatteryFlag of GetSystemPowerStatus

// A raw SMBIOS table as GetSystemFirmwareTable returns it: 8 byte header, then the structures
function table(...structures) {
    const body = Buffer.concat(structures.map((s) => Buffer.from(s)));
    const header = Buffer.alloc(8);
    header.writeUInt32LE(body.length, 4);
    return Buffer.concat([header, body]);
}
const BIOS = [0, 6, 0, 0, 1, 2, ...Buffer.from('Vendor\0' + '1.0\0\0')];
const END = [127, 4, 0, 0, 0, 0];
function enclosure(type) { return [3, 9, 1, 0, 1, type, 0, 0, 0, ...Buffer.from('Vendor\0\0')]; }
function enclosureNoStrings(type) { return [3, 9, 1, 0, 0, type, 0, 0, 0, 0, 0]; }

// `raw` is the machine's SMBIOS table; `written` is what the second call reports, the table's size when it works
function isBatteryPowered(raw, platformRole, written) {
    const marshal = {
        CreateVariable: (size) => {
            const memory = Buffer.alloc(size);
            return { memory: memory, toBuffer: () => memory };
        },
        CreateNativeProxy: () => ({
            CreateMethod: () => { },
            GetSystemPowerStatus: (stats) => { stats.memory[1] = NO_BATTERY; return { Val: 1 }; },
            GetSystemFirmwareTable: (provider, id, buffer) => {
                assert.strictEqual(provider, 0x52534D42); // 'RSMB'
                if (buffer === 0) { return { Val: raw.length }; }
                raw.copy(buffer.memory);
                return { Val: (written == null) ? raw.length : written };
            },
            PowerDeterminePlatformRole: () => ({ Val: platformRole })
        })
    };
    const otherModules = [];
    const sandbox = {
        module: { exports: {} },
        process: { platform: 'win32', env: { windir: 'C:\\Windows' } },
        require: (name) => {
            if (name === '_GenericMarshal') { return marshal; }
            otherModules.push(name);
            throw new Error('not available: ' + name);
        }
    };
    vm.runInNewContext(SOURCE, sandbox);
    const result = sandbox.module.exports.isBatteryPowered();
    // child_process and win-wmi can wait forever, smbios frees the table the core still uses
    assert.deepStrictEqual(otherModules, []);
    return result;
}

const DESKTOP = 1, MOBILE = 2; // POWER_PLATFORM_ROLE

test('a notebook without its battery counts as battery powered', () => {
    assert.strictEqual(isBatteryPowered(table(BIOS, enclosure(10), END), DESKTOP), true);
    assert.strictEqual(isBatteryPowered(table(BIOS, enclosureNoStrings(31), END), DESKTOP), true);
});

test('the chassis lock bit does not change the type', () => {
    assert.strictEqual(isBatteryPowered(table(BIOS, enclosure(0x80 | 10), END), DESKTOP), true);
});

test('a desktop does not', () => {
    assert.strictEqual(isBatteryPowered(table(BIOS, enclosure(3), END), DESKTOP), false);
});

test('the first enclosure decides', () => {
    assert.strictEqual(isBatteryPowered(table(BIOS, enclosure(3), enclosure(10), END), DESKTOP), false);
});

test('without a usable table the system type decides', () => {
    const whole = table(BIOS, enclosure(10), END);
    for (const raw of [Buffer.alloc(0), table(), table(BIOS, END), table([0, 0, 0, 0]), table([0, 200, 0, 0, 1])]) {
        assert.strictEqual(isBatteryPowered(raw, DESKTOP), false);
        assert.strictEqual(isBatteryPowered(raw, MOBILE), true);
    }
    assert.strictEqual(isBatteryPowered(whole, DESKTOP, 0), false); // the second call fails
    assert.strictEqual(isBatteryPowered(whole, DESKTOP, whole.length + 1), false); // the table grew between the calls
});
