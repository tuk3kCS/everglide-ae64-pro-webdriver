/* SPDX-License-Identifier: MIT
 * XS117 runtime. This is the only composition root. The private modules share
 * one board_state and compile together so no new call/stack boundary appears
 * in the scanner or interrupt handlers. Keep the symbol order pinned.
 */
#include "runtime/platform.h"
#include "runtime/contracts.h"
#include "runtime/ownership.h"
#include "runtime/diagnostics.h"
#include "runtime/profile_storage.h"
#include "runtime/settings_commands.h"
#include "runtime/profile_install.h"
#include "runtime/fn_lighting.h"
#include "runtime/profile_cycle.h"
#include "runtime/socd_pairs.h"
#include "runtime/physical_input.h"
#include "runtime/layer_lifecycle.h"
#include "runtime/controller_policy.h"
#include "runtime/usb_lifecycle.h"
#include "runtime/analog_input.h"
#include "runtime/scan.h"
#include "runtime/report_transport.h"
#include "runtime/scheduler.h"
#include "runtime/protocol.h"
