# Device serial-number display

The device-information response (`01 02`) supplies 12 serial/UID bytes at offsets 17 through 28. The original manufacturer web driver's retained decoder, [`evidence/P12.js.txt`](evidence/P12.js.txt), displays them using `sn: t.slice(17,29).join("")`: it concatenates the decimal value of every byte.

The previous replacement driver removed all zero and `0xff` bytes and decoded the remainder as UTF-8. The UID field is not UTF-8 text, so that produced replacement glyphs and control characters, and omitted meaningful identity bytes. `protocol.js` now mirrors the factory display format without removing bytes. The Overview and Diagnostics pages already render the returned `info.serial`, so both receive the corrected string.

This establishes the format used by the factory driver. It does not establish an equivalence to a printed packaging/sticker number, which was not supplied for comparison.

Firmware-update reconnection separately uses the complete 12-byte, fixed-width hexadecimal identifier in `js/firmware/flasher.js`. That machine identity representation remains unchanged so reconnect matching is independent of human-facing serial formatting.

Validation: `node tests/device-serial-tests.cjs` checks the manufacturer source expression and synthetic device replies containing zero, `0xff`, non-UTF-8 bytes, and leading zero digits. It performs no HID access or writes.

## Where the serial comes from

In stock v0.1.0.0, the DeviceInfo handler at `0x8002DA42` calls the helper at `0x8002ECA2` to fill response offsets 17 through 28. The helper calls the ROM OTP interface's shadow-read function for three 32-bit words at indices 8, 9, and 10 and emits those words little-endian. The HPM5300 SDK labels the field starting at word 8 **die trace**. Thus the serial shown in the Web Driver is derived from the MCU's factory-programmed one-time programmable memory. The read trace identifies the field and its format without exposing the captured keyboard's actual serial. [HPM5301 ROM API table](https://hpm-sdk.readthedocs.io/en/v1.6.0/_static/api_doc/html/HPM5300_2HPM5301_2hpm__romapi_8h_source.html) · [HPM5301 OTP field definitions](https://hpm-sdk.readthedocs.io/en/latest/api_doc/HPM5300_2HPM5301_2hpm__otp__table_8h_source.html)

The call site and helper bytes are identical in stock v0.1.0.0 and both application images from the physical upper-flash dump. In bootloader V1.0.4.0, the recovery DeviceInfo helper at `0x80005442` fills those 12 bytes with zeros. This field describes the Web Driver's DeviceInfo serial. Its relationship to any number printed on the keyboard or box is unverified. [Bootloader readback](BOOTLOADER_READBACK.md) · [Application bank readback](../hardware/PHYSICAL_FLASH_READBACK.md)
