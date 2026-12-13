/* AE64 Pro factory v0.0.8.0, decompiled with Ghidra 12.0.4.
 * Analysis pseudocode. Symbol names, types, and boundaries may be inferred. */

/* ram:000005ec FUN_ram_000005ec */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void FUN_ram_000005ec(void)

{
  gp = 0x80b00;
  if ((_DAT_ram_f000c200 & 0x10) != 0) {
    _DAT_ram_f000c200 = 0x10;
    DAT_ram_0008d2a4 = DAT_ram_0008d2a4 + 1;
  }
  return;
}



/* ram:00000686 FUN_ram_00000686 */

void FUN_ram_00000686(void)

{
  gp = 0x80b00;
  fence();
  return;
}



/* ram:00000cc2 FUN_ram_00000cc2 */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void FUN_ram_00000cc2(void)

{
  gp = 0x80b00;
  _DAT_ram_e6000008 = _DAT_ram_e6000000 + 24000;
  _DAT_ram_e600000c = (uint)(_DAT_ram_e6000008 < _DAT_ram_e6000000) + _DAT_ram_e6000004;
  (*(code *)&LAB_ram_8003150a)();
  return;
}



/* ram:00000cea thunk_FUN_ram_00000cc2 */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void thunk_FUN_ram_00000cc2(void)

{
  gp = 0x80b00;
  _DAT_ram_e6000008 = _DAT_ram_e6000000 + 24000;
  _DAT_ram_e600000c = (uint)(_DAT_ram_e6000008 < _DAT_ram_e6000000) + _DAT_ram_e6000004;
  (*(code *)&LAB_ram_8003150a)();
  return;
}



/* ram:00000cf4 FUN_ram_00000cf4 */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

undefined8 FUN_ram_00000cf4(undefined4 param_1,undefined4 param_2,undefined4 param_3)

{
  undefined4 uVar1;
  undefined4 uVar2;
  undefined4 uVar3;
  int iVar4;
  uint uVar5;
  undefined4 in_a7;
  
  uVar3 = DAT_csreg_07cd;
  uVar2 = DAT_csreg_07cb;
  iVar4 = mepc;
  uVar1 = mstatus;
  gp = 0x80b00;
  uVar5 = mcause & 0xfff;
  if ((int)mcause < 0) {
    if (uVar5 == 7) {
      thunk_FUN_ram_00000cc2();
      goto LAB_ram_00000d48;
    }
    if (uVar5 == 3) {
      FUN_ram_800352ee();
      _DAT_ram_e6600004 = 1;
      goto LAB_ram_00000d48;
    }
  }
  else if (uVar5 == 0xb) {
    FUN_ram_800352ec(in_a7,param_1,param_2,param_3,0xb,FUN_ram_800352ec);
    iVar4 = iVar4 + 4;
    goto LAB_ram_00000d48;
  }
  iVar4 = FUN_ram_80031488(mcause,mepc);
LAB_ram_00000d48:
  mstatus = uVar1;
  mepc = iVar4;
  DAT_csreg_07cd = uVar3;
  DAT_csreg_07cb = uVar2;
  return CONCAT44(param_2,param_1);
}



/* ram:00000dd0 FUN_ram_00000dd0 */

/* WARNING: This function may have set the stack pointer */

undefined8 FUN_ram_00000dd0(void)

{
  undefined4 *puVar1;
  undefined1 local_90 [8];
  undefined4 uStack_88;
  
  gp = 0x80b00;
  puVar1 = (undefined4 *)local_90;
  uStack_88 = 0x80;
  FUN_ram_80031ab2();
  FUN_ram_00000cf4();
  FUN_ram_80031ad4();
  if (DAT_ram_0008d2c4 != 0) {
    DAT_ram_0008d2c4 = 0;
    *(undefined1 **)DAT_ram_0008d2cc = local_90;
    puVar1 = *(undefined4 **)DAT_ram_0008d2c8;
    mepc = *puVar1;
  }
  DAT_csreg_07cb = *(undefined4 *)((int)puVar1 + 0x80);
  DAT_csreg_07cd = *(undefined4 *)((int)puVar1 + 0x84);
  mstatus = mstatus | 0x1800;
  mstatus = mstatus | *(uint *)((int)puVar1 + 8);
  tp = *(undefined4 *)((int)puVar1 + 0x10);
  return *(undefined8 *)((int)puVar1 + 0x28);
}



/* ram:00000ef6 FUN_ram_00000ef6 */

undefined8 FUN_ram_00000ef6(undefined4 param_1,undefined4 param_2)

{
  undefined4 *puVar1;
  undefined1 local_90 [16];
  
  gp = 0x80b00;
  *(undefined1 **)param_1 = local_90;
  puVar1 = *(undefined4 **)param_2;
  DAT_csreg_07cb = puVar1[0x20];
  DAT_csreg_07cd = puVar1[0x21];
  mepc = *puVar1;
  mstatus = puVar1[2] | 0x1800;
  tp = puVar1[4];
  return *(undefined8 *)(puVar1 + 10);
}



/* ram:00000f98 FUN_ram_00000f98 */

void FUN_ram_00000f98(void)

{
  gp = 0x80b00;
  return;
}



/* ram:00000fe2 FUN_ram_00000fe2 */

/* WARNING: Control flow encountered bad instruction data */

void FUN_ram_00000fe2(undefined4 param_1,int param_2,uint param_3,int param_4,uint param_5,
                     uint param_6,uint param_7,uint param_8)

{
  int in_t1;
  uint uVar1;
  uint uVar2;
  
  gp = 0x80b00;
  uVar2 = param_4 * 8 + (uint)*(byte *)(param_2 + (param_3 >> (param_4 * 8 & 0x1fU)));
  uVar1 = 0x20 - uVar2;
  if (uVar2 != 0x20) {
    param_5 = param_3 << (uVar1 & 0x1f);
    param_6 = in_t1 << (uVar1 & 0x1f) | param_8 >> (uVar2 & 0x1f);
    param_7 = param_8 << (uVar1 & 0x1f);
  }
  if ((param_7 >> 0x10 | param_6 % (param_5 >> 0x10) << 0x10) <
      (param_5 & 0xffff) * (param_6 / (param_5 >> 0x10))) {
                    /* WARNING: Bad instruction - Truncating control flow here */
    halt_baddata();
  }
                    /* WARNING: Bad instruction - Truncating control flow here */
  halt_baddata();
}



/* ram:80021000 factory_start */

/* WARNING: This function may have set the stack pointer */
/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void factory_start(void)

{
  mstatus = 0;
  FUN_ram_80033a56();
  FUN_ram_80033a2e();
  FUN_ram_80033a78();
  FUN_ram_800351ae();
  FUN_ram_80035122();
  FUN_ram_8003516a();
  _mtvec = 0;
  _DAT_csreg_07d0 = _DAT_csreg_07d0 | 2;
  FUN_ram_800352d6();
  do {
                    /* WARNING: Do nothing block with infinite loop */
  } while( true );
}



/* ram:80021d0c FUN_ram_80021d0c */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void FUN_ram_80021d0c(void)

{
  gp = 0x80b00;
  _DAT_ram_e6000008 = _DAT_ram_e6000000 + 24000;
  _DAT_ram_e600000c = (uint)(_DAT_ram_e6000008 < _DAT_ram_e6000000) + _DAT_ram_e6000004;
  (*(code *)&LAB_ram_00052554)();
  return;
}



/* ram:80021d34 thunk_FUN_ram_80021d0c */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void thunk_FUN_ram_80021d0c(void)

{
  gp = 0x80b00;
  _DAT_ram_e6000008 = _DAT_ram_e6000000 + 24000;
  _DAT_ram_e600000c = (uint)(_DAT_ram_e6000008 < _DAT_ram_e6000000) + _DAT_ram_e6000004;
  (*(code *)&LAB_ram_00052554)();
  return;
}



/* ram:80021d3e FUN_ram_80021d3e */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

undefined8 FUN_ram_80021d3e(undefined4 param_1,undefined4 param_2,undefined4 param_3)

{
  undefined4 uVar1;
  undefined4 uVar2;
  undefined4 uVar3;
  int iVar4;
  uint uVar5;
  undefined4 in_a7;
  
  uVar3 = DAT_csreg_07cd;
  uVar2 = DAT_csreg_07cb;
  iVar4 = mepc;
  uVar1 = mstatus;
  gp = 0x80b00;
  uVar5 = mcause & 0xfff;
  if ((int)mcause < 0) {
    if (uVar5 == 7) {
      thunk_FUN_ram_80021d0c();
      goto LAB_ram_80021d92;
    }
    if (uVar5 == 3) {
      (*(code *)&SUB_ram_00056338)();
      _DAT_ram_e6600004 = 1;
      goto LAB_ram_80021d92;
    }
  }
  else if (uVar5 == 0xb) {
    FUN_ram_800352ec(in_a7,param_1,param_2,param_3,0xb,FUN_ram_800352ec);
    iVar4 = iVar4 + 4;
    goto LAB_ram_80021d92;
  }
  iVar4 = (*(code *)&SUB_ram_000524d2)(mcause,mepc);
LAB_ram_80021d92:
  mstatus = uVar1;
  mepc = iVar4;
  DAT_csreg_07cd = uVar3;
  DAT_csreg_07cb = uVar2;
  return CONCAT44(param_2,param_1);
}



/* ram:80021e1a FUN_ram_80021e1a */

/* WARNING: This function may have set the stack pointer */
/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

undefined8 FUN_ram_80021e1a(void)

{
  undefined4 *puVar1;
  undefined1 local_90 [8];
  undefined4 uStack_88;
  
  gp = 0x80b00;
  puVar1 = (undefined4 *)local_90;
  uStack_88 = 0x80;
  (*(code *)&SUB_ram_00052afc)();
  FUN_ram_80021d3e();
  (*(code *)&SUB_ram_00052b1e)();
  if (_DAT_ram_800ae30e != 0) {
    _DAT_ram_800ae30e = 0;
    *(undefined1 **)_DAT_ram_800ae316 = local_90;
    puVar1 = *(undefined4 **)_DAT_ram_800ae312;
    mepc = *puVar1;
  }
  DAT_csreg_07cb = *(undefined4 *)((int)puVar1 + 0x80);
  DAT_csreg_07cd = *(undefined4 *)((int)puVar1 + 0x84);
  mstatus = mstatus | 0x1800;
  mstatus = mstatus | *(uint *)((int)puVar1 + 8);
  tp = *(undefined4 *)((int)puVar1 + 0x10);
  return *(undefined8 *)((int)puVar1 + 0x28);
}



/* ram:80021f28 FUN_ram_80021f28 */

uint FUN_ram_80021f28(void)

{
  uint uVar1;
  
  uVar1 = mstatus;
  gp = 0x80b00;
  mstatus = mstatus & 0xfffffff7;
  return uVar1;
}



/* ram:80021f2e FUN_ram_80021f2e */

void FUN_ram_80021f2e(undefined4 param_1)

{
  gp = 0x80b00;
  mstatus = param_1;
  return;
}



/* ram:80021f34 FUN_ram_80021f34 */

void FUN_ram_80021f34(undefined4 param_1)

{
  gp = 0x80b00;
  mstatus = *(undefined4 *)(*(int *)param_1 + 8);
  FUN_ram_80021fa2();
  return;
}



/* ram:80021f40 FUN_ram_80021f40 */

void FUN_ram_80021f40(undefined4 param_1)

{
  undefined1 local_90 [8];
  undefined4 uStack_88;
  
  gp = 0x80b00;
  *(undefined1 **)param_1 = local_90;
  uStack_88 = 0;
  if ((mstatus & 8) != 0) {
    uStack_88 = 0x80;
  }
  FUN_ram_80021fa2();
  return;
}



/* ram:80021fa2 FUN_ram_80021fa2 */

undefined8 FUN_ram_80021fa2(void)

{
  undefined4 in_stack_00000000;
  uint in_stack_00000008;
  undefined4 in_stack_00000010;
  undefined8 in_stack_00000028;
  undefined4 in_stack_00000080;
  undefined4 in_stack_00000084;
  
  gp = 0x80b00;
  DAT_csreg_07cb = in_stack_00000080;
  DAT_csreg_07cd = in_stack_00000084;
  mepc = in_stack_00000000;
  mstatus = in_stack_00000008 | 0x1800;
  tp = in_stack_00000010;
  return in_stack_00000028;
}



/* ram:80022362 FUN_ram_80022362 */

undefined8 FUN_ram_80022362(uint param_1,uint param_2,uint param_3,uint param_4)

{
  bool bVar1;
  uint uVar2;
  uint uVar3;
  uint uVar4;
  uint uVar5;
  uint uVar6;
  uint uVar7;
  uint uVar8;
  uint uVar9;
  uint uVar10;
  uint uVar11;
  int iVar12;
  uint uVar13;
  
  gp = 0x80b00;
  uVar2 = param_2 >> 0x14 & 0x7ff;
  uVar9 = param_1 >> 0x1d | (param_2 & 0xfffff) << 3;
  uVar13 = param_4 >> 0x14 & 0x7ff;
  param_2 = param_2 >> 0x1f;
  uVar6 = param_4 >> 0x1f;
  uVar8 = param_3 >> 0x1d | (param_4 & 0xfffff) << 3;
  uVar3 = param_1 * 8;
  uVar4 = param_3 * 8;
  uVar11 = uVar2 - uVar13;
  uVar7 = uVar2;
  uVar5 = uVar3;
  uVar10 = uVar9;
  if (param_2 == uVar6) {
    if ((int)uVar11 < 1) {
      if (uVar11 == 0) {
        uVar7 = uVar2 + 1;
        if ((uVar7 & 0x7fe) == 0) {
          if (uVar2 != 0) {
            uVar5 = uVar4;
            uVar10 = uVar8;
            if ((uVar9 != 0 || uVar3 != 0) &&
               (uVar5 = uVar3, uVar10 = uVar9, uVar4 != 0 || uVar8 != 0)) goto LAB_ram_800225b0;
            goto LAB_ram_800223e2;
          }
          uVar7 = uVar2;
          uVar5 = uVar4;
          uVar10 = uVar8;
          if ((uVar9 != 0 || uVar3 != 0) &&
             (uVar5 = uVar3, uVar10 = uVar9, uVar8 != 0 || uVar4 != 0)) {
            uVar5 = uVar4 + uVar3;
            uVar10 = uVar8 + uVar9 + (uint)(uVar5 < uVar3);
            if ((int)(uVar10 * 0x100) < 0) {
              uVar7 = 1;
              uVar10 = uVar10 & 0xff7fffff;
            }
          }
        }
        else {
          if (uVar7 == 0x7ff) {
            uVar2 = 0x7ff;
            goto LAB_ram_800228d4;
          }
          uVar8 = uVar8 + uVar9 + (uint)(uVar4 + uVar3 < uVar3);
          uVar5 = uVar8 * -0x80000000 | uVar4 + uVar3 >> 1;
          uVar10 = uVar8 >> 1;
        }
      }
      else {
        uVar7 = uVar13 - uVar2;
        if (uVar2 == 0) {
          uVar5 = uVar4;
          uVar10 = uVar8;
          if (uVar9 == 0 && uVar3 == 0) goto LAB_ram_80022588;
          if (uVar7 - 1 == 0) goto LAB_ram_800223c8;
          bVar1 = uVar7 != 0x7ff;
          uVar7 = uVar7 - 1;
          if (bVar1) goto LAB_ram_800224d2;
        }
        else {
          uVar5 = uVar4;
          uVar10 = uVar8;
          if (uVar13 != 0x7ff) {
            uVar9 = uVar9 | 0x800000;
LAB_ram_800224d2:
            if ((int)uVar7 < 0x39) {
              if (0x1f < (int)uVar7) {
                iVar12 = 0;
                if (uVar7 != 0x20) {
                  iVar12 = uVar9 << (0x40 - uVar7 & 0x1f);
                }
                uVar10 = uVar9 >> (uVar7 - 0x20 & 0x1f) | (uint)(iVar12 != 0 || uVar3 != 0);
                goto LAB_ram_80022540;
              }
              uVar10 = uVar9 << (0x20 - uVar7 & 0x1f) | uVar3 >> (uVar7 & 0x1f) |
                       (uint)(uVar3 << (0x20 - uVar7 & 0x1f) != 0);
              uVar9 = uVar9 >> (uVar7 & 0x1f);
            }
            else {
              uVar10 = (uint)(uVar9 != 0 || uVar3 != 0);
LAB_ram_80022540:
              uVar9 = 0;
            }
            uVar5 = uVar4 + uVar10;
            uVar10 = uVar9 + uVar8 + (uint)(uVar5 < uVar10);
            goto LAB_ram_80022436;
          }
        }
LAB_ram_800223e2:
        uVar7 = 0x7ff;
      }
    }
    else {
      if (uVar13 == 0) {
        uVar7 = uVar11;
        if (uVar8 == 0 && uVar4 == 0) goto LAB_ram_80022588;
        if (uVar11 - 1 != 0) {
          bVar1 = uVar11 == 0x7ff;
          uVar11 = uVar11 - 1;
          if (bVar1) goto LAB_ram_800223e2;
          goto LAB_ram_800223f8;
        }
LAB_ram_800223c8:
        uVar5 = uVar4 + uVar3;
        uVar10 = uVar8 + uVar9 + (uint)(uVar5 < uVar3);
        uVar13 = 1;
      }
      else {
        if (uVar2 == 0x7ff) goto LAB_ram_80022588;
        uVar8 = uVar8 | 0x800000;
LAB_ram_800223f8:
        if ((int)uVar11 < 0x39) {
          if (0x1f < (int)uVar11) {
            iVar12 = 0;
            if (uVar11 != 0x20) {
              iVar12 = uVar8 << (0x40 - uVar11 & 0x1f);
            }
            uVar10 = uVar8 >> (uVar11 - 0x20 & 0x1f) | (uint)(iVar12 != 0 || uVar4 != 0);
            goto LAB_ram_8002248e;
          }
          uVar10 = uVar8 << (0x20 - uVar11 & 0x1f) | uVar4 >> (uVar11 & 0x1f) |
                   (uint)(uVar4 << (0x20 - uVar11 & 0x1f) != 0);
          uVar8 = uVar8 >> (uVar11 & 0x1f);
        }
        else {
          uVar10 = (uint)(uVar8 != 0 || uVar4 != 0);
LAB_ram_8002248e:
          uVar8 = 0;
        }
        uVar5 = uVar3 + uVar10;
        uVar10 = uVar8 + uVar9 + (uint)(uVar5 < uVar10);
        uVar13 = uVar2;
      }
LAB_ram_80022436:
      uVar7 = uVar13;
      if ((int)(uVar10 << 8) < 0) {
        uVar2 = uVar13 + 1;
        if (uVar2 == 0x7ff) {
LAB_ram_800228d4:
          uVar10 = 0;
          uVar8 = 0;
          goto LAB_ram_800228ea;
        }
        uVar7 = uVar2;
        uVar5 = (uVar10 & 0xff7fffff) << 0x1f | uVar5 >> 1 | uVar5 & 1;
        uVar10 = (uVar10 & 0xff7fffff) >> 1;
      }
    }
  }
  else {
    if ((int)uVar11 < 1) {
      if (uVar11 != 0) {
        uVar7 = uVar13 - uVar2;
        if (uVar2 == 0) {
          uVar5 = uVar4;
          uVar10 = uVar8;
          param_2 = uVar6;
          if (uVar9 == 0 && uVar3 == 0) goto LAB_ram_80022588;
          if (uVar7 - 1 == 0) {
            uVar5 = uVar4 + param_1 * -8;
            uVar10 = (uVar8 - uVar9) - (uint)(uVar4 < uVar5);
            goto LAB_ram_80022608;
          }
          bVar1 = uVar7 != 0x7ff;
          uVar7 = uVar7 - 1;
          if (bVar1) goto LAB_ram_80022700;
        }
        else if (uVar13 != 0x7ff) {
          uVar9 = uVar9 | 0x800000;
LAB_ram_80022700:
          if ((int)uVar7 < 0x39) {
            if (0x1f < (int)uVar7) {
              iVar12 = 0;
              if (uVar7 != 0x20) {
                iVar12 = uVar9 << (0x40 - uVar7 & 0x1f);
              }
              uVar5 = uVar9 >> (uVar7 - 0x20 & 0x1f) | (uint)(iVar12 != 0 || uVar3 != 0);
              goto LAB_ram_80022772;
            }
            uVar5 = uVar9 << (0x20 - uVar7 & 0x1f) | uVar3 >> (uVar7 & 0x1f) |
                    (uint)(uVar3 << (0x20 - uVar7 & 0x1f) != 0);
            uVar9 = uVar9 >> (uVar7 & 0x1f);
          }
          else {
            uVar5 = (uint)(uVar3 != 0 || uVar9 != 0);
LAB_ram_80022772:
            uVar9 = 0;
          }
          uVar5 = uVar4 - uVar5;
          uVar10 = (uVar8 - uVar9) - (uint)(uVar4 < uVar5);
          goto LAB_ram_80022658;
        }
        uVar7 = 0x7ff;
        uVar5 = uVar4;
        uVar10 = uVar8;
        param_2 = uVar6;
        goto LAB_ram_80022588;
      }
      if ((uVar2 + 1 & 0x7fe) == 0) {
        if (uVar2 == 0) {
          if (uVar9 == 0 && uVar3 == 0) {
            uVar5 = uVar4;
            uVar10 = uVar8;
            param_2 = uVar6;
            if (uVar8 == 0 && uVar4 == 0) goto LAB_ram_80022872;
          }
          else if (uVar8 != 0 || uVar4 != 0) {
            uVar5 = uVar3 + param_3 * -8;
            uVar10 = (uVar9 - uVar8) - (uint)(uVar3 < uVar5);
            if ((int)(uVar10 * 0x100) < 0) {
              uVar5 = uVar4 + param_1 * -8;
              uVar10 = (uVar8 - uVar9) - (uint)(uVar4 < uVar5);
              param_2 = uVar6;
            }
            else if (uVar5 == 0 && uVar10 == 0) {
              uVar10 = 0;
              param_2 = 0;
              uVar8 = 0;
              goto LAB_ram_800228ea;
            }
          }
          goto LAB_ram_80022588;
        }
        if (uVar9 == 0 && uVar3 == 0) {
          uVar5 = uVar4;
          uVar10 = uVar8;
          param_2 = uVar6;
          if (uVar8 == 0 && uVar4 == 0) {
LAB_ram_800225b0:
            param_2 = 0;
            uVar10 = 0x400000;
            uVar8 = 0;
            uVar2 = 0x7ff;
            goto LAB_ram_800228ea;
          }
        }
        else if (uVar8 != 0 || uVar4 != 0) goto LAB_ram_800225b0;
        goto LAB_ram_800223e2;
      }
      uVar5 = uVar3 + param_3 * -8;
      uVar10 = (uVar9 - uVar8) - (uint)(uVar3 < uVar5);
      if ((int)(uVar10 * 0x100) < 0) {
        uVar5 = uVar4 + param_1 * -8;
        uVar10 = (uVar8 - uVar9) - (uint)(uVar4 < uVar5);
        param_2 = uVar6;
      }
      else if (uVar5 == 0 && uVar10 == 0) {
        uVar2 = 0;
LAB_ram_80022872:
        param_2 = 0;
        goto LAB_ram_800228d4;
      }
    }
    else {
      uVar6 = param_2;
      if (uVar13 == 0) {
        uVar7 = uVar11;
        if (uVar8 == 0 && uVar4 == 0) goto LAB_ram_80022588;
        if (uVar11 - 1 != 0) {
          bVar1 = uVar11 == 0x7ff;
          uVar11 = uVar11 - 1;
          if (bVar1) goto LAB_ram_800223e2;
          goto LAB_ram_80022614;
        }
        uVar5 = uVar3 + param_3 * -8;
        uVar10 = (uVar9 - uVar8) - (uint)(uVar3 < uVar5);
LAB_ram_80022608:
        uVar13 = 1;
      }
      else {
        if (uVar2 == 0x7ff) goto LAB_ram_80022588;
        uVar8 = uVar8 | 0x800000;
LAB_ram_80022614:
        if ((int)uVar11 < 0x39) {
          if (0x1f < (int)uVar11) {
            iVar12 = 0;
            if (uVar11 != 0x20) {
              iVar12 = uVar8 << (0x40 - uVar11 & 0x1f);
            }
            uVar5 = uVar8 >> (uVar11 - 0x20 & 0x1f) | (uint)(iVar12 != 0 || uVar4 != 0);
            goto LAB_ram_800226a8;
          }
          uVar5 = uVar8 << (0x20 - uVar11 & 0x1f) | uVar4 >> (uVar11 & 0x1f) |
                  (uint)(uVar4 << (0x20 - uVar11 & 0x1f) != 0);
          uVar8 = uVar8 >> (uVar11 & 0x1f);
        }
        else {
          uVar5 = (uint)(uVar4 != 0 || uVar8 != 0);
LAB_ram_800226a8:
          uVar8 = 0;
        }
        uVar5 = uVar3 - uVar5;
        uVar10 = (uVar9 - uVar8) - (uint)(uVar3 < uVar5);
        uVar13 = uVar2;
      }
LAB_ram_80022658:
      uVar7 = uVar13;
      param_2 = uVar6;
      if (-1 < (int)(uVar10 << 8)) goto LAB_ram_80022588;
      uVar10 = uVar10 & 0x7fffff;
      uVar2 = uVar13;
    }
    if (uVar10 == 0) {
      iVar12 = FUN_ram_80024c3e(uVar5);
      uVar8 = iVar12 + 0x18;
      if ((int)uVar8 < 0x20) goto LAB_ram_80022826;
      uVar10 = uVar5 << (iVar12 - 8U & 0x1f);
      uVar5 = 0;
    }
    else {
      iVar12 = FUN_ram_80024c3e(uVar10);
      uVar8 = iVar12 - 8;
LAB_ram_80022826:
      uVar10 = uVar5 >> (0x20 - uVar8 & 0x1f) | uVar10 << (uVar8 & 0x1f);
      uVar5 = uVar5 << (uVar8 & 0x1f);
    }
    if ((int)uVar8 < (int)uVar2) {
      uVar7 = uVar2 - uVar8;
      uVar10 = uVar10 & 0xff7fffff;
    }
    else {
      uVar9 = (uVar8 - uVar2) + 1;
      if ((int)uVar9 < 0x20) {
        uVar5 = uVar10 << (0x20 - uVar9 & 0x1f) | uVar5 >> (uVar9 & 0x1f) |
                (uint)(uVar5 << (0x20 - uVar9 & 0x1f) != 0);
        uVar10 = uVar10 >> (uVar9 & 0x1f);
      }
      else {
        iVar12 = 0;
        if (uVar9 != 0x20) {
          iVar12 = uVar10 << (0x40 - uVar9 & 0x1f);
        }
        uVar5 = uVar10 >> ((uVar8 - uVar2) - 0x1f & 0x1f) | (uint)(iVar12 != 0 || uVar5 != 0);
        uVar10 = 0;
      }
      uVar7 = 0;
    }
  }
LAB_ram_80022588:
  uVar2 = uVar7;
  uVar8 = uVar5;
  if (((uVar5 & 7) != 0) && ((uVar5 & 0xf) != 4)) {
    uVar8 = uVar5 + 4;
    uVar10 = uVar10 + (uVar8 < uVar5);
  }
LAB_ram_800228ea:
  if ((int)(uVar10 << 8) < 0) {
    uVar2 = uVar2 + 1;
    if (uVar2 == 0x7ff) {
      uVar10 = 0;
      uVar8 = 0;
    }
    else {
      uVar10 = uVar10 & 0xff7fffff;
    }
  }
  uVar8 = uVar10 << 0x1d | uVar8 >> 3;
  uVar9 = uVar10 >> 3;
  if (uVar2 == 0x7ff) {
    uVar9 = 0;
    bVar1 = uVar8 != 0;
    uVar8 = 0;
    if (bVar1 || uVar10 >> 3 != 0) {
      uVar9 = 0x80000;
      uVar8 = 0;
      param_2 = 0;
    }
  }
  return CONCAT44(uVar9 & 0xfffff | (uVar2 & 0x7ff) << 0x14 | param_2 << 0x1f,uVar8);
}



/* ram:80022954 FUN_ram_80022954 */

undefined8 FUN_ram_80022954(uint param_1,uint param_2,uint param_3,uint param_4)

{
  uint uVar1;
  uint uVar2;
  uint uVar3;
  uint uVar4;
  uint uVar5;
  uint uVar6;
  int iVar7;
  int iVar8;
  int iVar9;
  uint uVar10;
  uint uVar11;
  uint uVar12;
  int iVar13;
  uint uVar14;
  uint uVar15;
  uint uVar16;
  uint uVar17;
  uint uVar18;
  
  gp = 0x80b00;
  uVar10 = param_2 >> 0x14 & 0x7ff;
  uVar1 = param_2 & 0xfffff;
  if (uVar10 == 0) {
    if (uVar1 == 0 && param_1 == 0) {
      param_1 = 0;
      iVar13 = 0;
      uVar10 = 1;
      uVar1 = 0;
      goto LAB_ram_800229a8;
    }
    if (uVar1 == 0) {
      iVar7 = FUN_ram_80024c3e();
      iVar9 = iVar7 + 0x15;
      iVar13 = iVar7 + 0x20;
      if (iVar9 < 0x1d) goto LAB_ram_80022a16;
      uVar1 = param_1 << (iVar7 - 8U & 0x1f);
      param_1 = 0;
    }
    else {
      iVar13 = FUN_ram_80024c3e(uVar1);
      iVar9 = iVar13 + -0xb;
LAB_ram_80022a16:
      uVar1 = param_1 >> (0x1dU - iVar9 & 0x1f) | uVar1 << (iVar13 - 8U & 0x1f);
      param_1 = param_1 << (iVar13 - 8U & 0x1f);
    }
    iVar13 = -0x3f3 - iVar13;
LAB_ram_800229a6:
    uVar10 = 0;
  }
  else {
    if (uVar10 != 0x7ff) {
      uVar1 = param_1 >> 0x1d | uVar1 << 3 | 0x800000;
      param_1 = param_1 << 3;
      iVar13 = uVar10 - 0x3ff;
      goto LAB_ram_800229a6;
    }
    if (uVar1 == 0 && param_1 == 0) {
      param_1 = 0;
      iVar13 = 0x7ff;
      uVar10 = 2;
      uVar1 = 0;
    }
    else {
      iVar13 = 0x7ff;
      uVar10 = 3;
    }
  }
LAB_ram_800229a8:
  uVar6 = param_4 >> 0x14 & 0x7ff;
  uVar2 = param_4 & 0xfffff;
  uVar12 = param_4 >> 0x1f;
  if (uVar6 == 0) {
    if (uVar2 == 0 && param_3 == 0) {
      uVar2 = 0;
      iVar7 = 0;
      uVar6 = 1;
      param_3 = 0;
      goto LAB_ram_800229dc;
    }
    if (uVar2 == 0) {
      iVar9 = FUN_ram_80024c3e(param_3);
      iVar8 = iVar9 + 0x15;
      iVar7 = iVar9 + 0x20;
      if (iVar8 < 0x1d) goto LAB_ram_80022a92;
      uVar2 = param_3 << (iVar9 - 8U & 0x1f);
      param_3 = 0;
    }
    else {
      iVar7 = FUN_ram_80024c3e(uVar2);
      iVar8 = iVar7 + -0xb;
LAB_ram_80022a92:
      uVar2 = param_3 >> (0x1dU - iVar8 & 0x1f) | uVar2 << (iVar7 - 8U & 0x1f);
      param_3 = param_3 << (iVar7 - 8U & 0x1f);
    }
    iVar7 = -0x3f3 - iVar7;
LAB_ram_800229da:
    uVar6 = 0;
  }
  else {
    if (uVar6 != 0x7ff) {
      uVar2 = param_3 >> 0x1d | uVar2 << 3 | 0x800000;
      param_3 = param_3 << 3;
      iVar7 = uVar6 - 0x3ff;
      goto LAB_ram_800229da;
    }
    if (uVar2 == 0 && param_3 == 0) {
      uVar2 = 0;
      iVar7 = 0x7ff;
      uVar6 = 2;
      param_3 = 0;
    }
    else {
      iVar7 = 0x7ff;
      uVar6 = 3;
    }
  }
LAB_ram_800229dc:
  iVar13 = iVar13 - iVar7;
  uVar5 = (param_2 ^ param_4) >> 0x1f;
  switch(uVar10 << 2 | uVar6) {
  case 1:
  case 8:
  case 9:
    goto switchD_ram_80022a00_caseD_1;
  case 2:
  case 4:
  case 6:
    goto switchD_ram_80022a00_caseD_2;
  case 3:
  case 7:
  case 0xb:
    param_1 = param_3;
    break;
  case 5:
  case 10:
  case 0xf:
    uVar2 = 0x80000;
    uVar12 = 0;
    uVar6 = 3;
    param_1 = 0;
    break;
  case 0xc:
  case 0xd:
  case 0xe:
    uVar2 = uVar1;
    uVar12 = param_2 >> 0x1f;
    uVar6 = uVar10;
    break;
  default:
    if ((uVar2 < uVar1) || ((uVar1 == uVar2 && (param_3 <= param_1)))) {
      uVar12 = uVar1 << 0x1f;
      uVar10 = param_1 << 0x1f;
      uVar1 = uVar1 >> 1;
      param_1 = uVar12 | param_1 >> 1;
    }
    else {
      iVar13 = iVar13 + -1;
      uVar10 = 0;
    }
    uVar2 = uVar2 << 8;
    uVar4 = param_3 >> 0x18 | uVar2;
    uVar11 = uVar2 >> 0x10;
    uVar15 = uVar1 / uVar11;
    uVar6 = param_3 >> 0x18 | uVar2 & 0xffff;
    uVar3 = param_3 * 0x100;
    uVar12 = uVar6 * uVar15;
    uVar2 = param_1 >> 0x10 | uVar1 % uVar11 << 0x10;
    uVar1 = uVar15;
    if (uVar2 < uVar12) {
      uVar2 = uVar2 + uVar4;
      uVar1 = uVar15 - 1;
      if ((uVar4 <= uVar2) && (uVar2 < uVar12)) {
        uVar1 = uVar15 - 2;
        uVar2 = uVar2 + uVar4;
      }
    }
    uVar17 = (uVar2 - uVar12) / uVar11;
    uVar15 = uVar6 * uVar17;
    uVar12 = (uVar2 - uVar12) % uVar11 << 0x10 | param_1 & 0xffff;
    uVar2 = uVar17;
    if (uVar12 < uVar15) {
      uVar12 = uVar12 + uVar4;
      uVar2 = uVar17 - 1;
      if ((uVar4 <= uVar12) && (uVar12 < uVar15)) {
        uVar2 = uVar17 - 2;
        uVar12 = uVar12 + uVar4;
      }
    }
    uVar1 = uVar1 << 0x10 | uVar2;
    uVar14 = uVar3 & 0xffff;
    uVar12 = uVar12 - uVar15;
    uVar16 = uVar3 >> 0x10;
    uVar15 = uVar14 * (uVar2 & 0xffff);
    uVar17 = (uVar1 >> 0x10) * uVar14;
    uVar2 = (uVar15 >> 0x10) + uVar16 * (uVar2 & 0xffff) + uVar17;
    iVar7 = (uVar1 >> 0x10) * uVar16;
    if (uVar2 < uVar17) {
      iVar7 = iVar7 + 0x10000;
    }
    uVar17 = (uVar2 >> 0x10) + iVar7;
    uVar15 = uVar2 * 0x10000 + (uVar15 & 0xffff);
    if ((uVar12 < uVar17) ||
       ((uVar2 = uVar1, uVar18 = uVar10, uVar12 == uVar17 && (uVar10 < uVar15)))) {
      uVar18 = uVar10 + uVar3;
      uVar12 = uVar12 + (uVar18 < uVar10) + uVar4;
      uVar2 = uVar1 - 1;
      if (((uVar4 < uVar12) || ((uVar4 == uVar12 && (uVar18 < uVar10 == 0)))) &&
         ((uVar12 < uVar17 || ((uVar17 == uVar12 && (uVar18 < uVar15)))))) {
        uVar18 = uVar18 + uVar3;
        uVar2 = uVar1 - 2;
        uVar12 = uVar12 + (uVar18 < uVar3) + uVar4;
      }
    }
    uVar15 = uVar18 - uVar15;
    uVar1 = (uVar12 - uVar17) - (uint)(uVar18 < uVar15);
    uVar12 = uVar5;
    param_1 = 0xffffffff;
    if (uVar4 != uVar1) {
      uVar17 = uVar1 / uVar11;
      uVar5 = uVar6 * uVar17;
      uVar10 = uVar1 % uVar11 << 0x10 | uVar15 >> 0x10;
      uVar1 = uVar17;
      if (uVar10 < uVar5) {
        uVar10 = uVar10 + uVar4;
        uVar1 = uVar17 - 1;
        if ((uVar4 <= uVar10) && (uVar10 < uVar5)) {
          uVar1 = uVar17 - 2;
          uVar10 = uVar10 + uVar4;
        }
      }
      uVar17 = (uVar10 - uVar5) / uVar11;
      uVar6 = uVar6 * uVar17;
      uVar5 = (uVar10 - uVar5) % uVar11 << 0x10 | uVar15 & 0xffff;
      uVar10 = uVar17;
      if (uVar5 < uVar6) {
        uVar5 = uVar5 + uVar4;
        uVar10 = uVar17 - 1;
        if ((uVar4 <= uVar5) && (uVar5 < uVar6)) {
          uVar10 = uVar17 - 2;
          uVar5 = uVar5 + uVar4;
        }
      }
      uVar1 = uVar1 << 0x10 | uVar10;
      uVar5 = uVar5 - uVar6;
      uVar6 = (uVar10 & 0xffff) * uVar14;
      uVar14 = (uVar1 >> 0x10) * uVar14;
      iVar7 = uVar16 * (uVar1 >> 0x10);
      uVar10 = (uVar6 >> 0x10) + uVar16 * (uVar10 & 0xffff) + uVar14;
      if (uVar10 < uVar14) {
        iVar7 = iVar7 + 0x10000;
      }
      uVar11 = (uVar10 >> 0x10) + iVar7;
      uVar10 = uVar10 * 0x10000 + (uVar6 & 0xffff);
      if (uVar5 < uVar11) {
LAB_ram_80022d00:
        uVar5 = uVar5 + uVar4;
        param_1 = uVar1 - 1;
        uVar6 = uVar3;
        if (uVar5 < uVar4) {
LAB_ram_80022d2a:
          if (uVar5 != uVar11) goto LAB_ram_80022d32;
        }
        else {
          if (uVar5 < uVar11) {
LAB_ram_80022d18:
            param_1 = uVar1 - 2;
            uVar6 = param_3 << 9;
            uVar5 = (uVar6 < uVar3) + uVar4 + uVar5;
            goto LAB_ram_80022d2a;
          }
          if (uVar5 != uVar11) goto LAB_ram_80022d32;
          if (uVar3 < uVar10) goto LAB_ram_80022d18;
        }
        if (uVar10 == uVar6) goto LAB_ram_80022d36;
      }
      else {
        param_1 = uVar1;
        if (uVar5 == uVar11) {
          if (uVar10 == 0) goto LAB_ram_80022d36;
          goto LAB_ram_80022d00;
        }
      }
LAB_ram_80022d32:
      param_1 = param_1 | 1;
    }
    goto LAB_ram_80022d36;
  }
  if (uVar6 == 3) {
    uVar2 = 0x80000;
    uVar1 = 0;
    iVar7 = 0x7ff;
    uVar12 = 0;
    goto LAB_ram_80022d86;
  }
  uVar5 = uVar12;
  if (uVar6 == 1) {
switchD_ram_80022a00_caseD_2:
    uVar2 = 0;
    uVar1 = 0;
    uVar12 = uVar5;
LAB_ram_80022e48:
    iVar7 = 0;
  }
  else {
    if (uVar6 != 2) {
LAB_ram_80022d36:
      iVar7 = iVar13 + 0x3ff;
      uVar5 = uVar12;
      if (iVar7 < 1) {
        uVar1 = 1 - iVar7;
        if (0x38 < (int)uVar1) goto switchD_ram_80022a00_caseD_2;
        if ((int)uVar1 < 0x20) {
          uVar10 = uVar2 << (iVar13 + 0x41eU & 0x1f) | param_1 >> (uVar1 & 0x1f) |
                   (uint)(param_1 << (iVar13 + 0x41eU & 0x1f) != 0);
          uVar2 = uVar2 >> (uVar1 & 0x1f);
        }
        else {
          iVar9 = 0;
          if (uVar1 != 0x20) {
            iVar9 = uVar2 << (iVar13 + 0x43eU & 0x1f);
          }
          uVar10 = uVar2 >> (-iVar7 - 0x1fU & 0x1f) | (uint)(iVar9 != 0 || param_1 != 0);
          uVar2 = 0;
        }
        uVar1 = uVar10;
        if (((uVar10 & 7) != 0) && ((uVar10 & 0xf) != 4)) {
          uVar1 = uVar10 + 4;
          uVar2 = uVar2 + (uVar1 < uVar10);
        }
        if ((int)(uVar2 << 8) < 0) {
          uVar2 = 0;
          uVar1 = 0;
          iVar7 = 1;
          goto LAB_ram_80022d86;
        }
        uVar1 = uVar2 << 0x1d | uVar1 >> 3;
        uVar2 = uVar2 >> 3;
        goto LAB_ram_80022e48;
      }
      uVar1 = param_1;
      if (((param_1 & 7) != 0) && ((param_1 & 0xf) != 4)) {
        uVar1 = param_1 + 4;
        uVar2 = uVar2 + (uVar1 < param_1);
      }
      if ((int)(uVar2 << 7) < 0) {
        uVar2 = uVar2 & 0xfeffffff;
        iVar7 = iVar13 + 0x400;
      }
      if (iVar7 < 0x7ff) {
        uVar1 = uVar2 << 0x1d | uVar1 >> 3;
        uVar2 = uVar2 >> 3;
        goto LAB_ram_80022d86;
      }
    }
switchD_ram_80022a00_caseD_1:
    uVar12 = uVar5;
    uVar2 = 0;
    uVar1 = 0;
    iVar7 = 0x7ff;
  }
LAB_ram_80022d86:
  return CONCAT44(iVar7 << 0x14 | uVar2 & 0xfffff | uVar12 << 0x1f,uVar1);
}



/* ram:80022e96 FUN_ram_80022e96 */

undefined4 FUN_ram_80022e96(uint param_1,uint param_2,uint param_3,uint param_4)

{
  int iVar1;
  uint uVar2;
  uint uVar3;
  int iVar4;
  int iVar5;
  uint uVar6;
  uint uVar7;
  
  gp = 0x80b00;
  uVar7 = param_2 >> 0x14 & 0x7ff;
  uVar3 = param_4 >> 0x14 & 0x7ff;
  uVar2 = param_2 & 0xfffff;
  uVar6 = param_4 & 0xfffff;
  iVar4 = -((int)param_2 >> 0x1f);
  iVar5 = -((int)param_4 >> 0x1f);
  if (((uVar7 == 0x7ff) && (uVar2 != 0 || param_1 != 0)) ||
     ((uVar3 == 0x7ff && (uVar6 != 0 || param_3 != 0)))) {
    return 0xfffffffe;
  }
  iVar1 = iVar4;
  if (uVar3 == 0) {
    if (uVar7 == 0 && (uVar2 == 0 && param_1 == 0)) {
      if (param_3 == 0 && uVar6 == 0) {
        gp = 0x80b00;
        return 0;
      }
      goto joined_r0x80022f16;
    }
    if (param_3 == 0 && uVar6 == 0) goto joined_r0x80022f2a;
  }
  else if (uVar7 == 0 && (uVar2 == 0 && param_1 == 0)) goto joined_r0x80022f16;
  if ((iVar5 == iVar4) && (iVar1 = iVar5, uVar7 <= uVar3)) {
    if (uVar3 <= uVar7) {
      iVar1 = iVar4;
      if (uVar6 < uVar2) goto joined_r0x80022f2a;
      iVar5 = iVar4;
      if (uVar2 == uVar6) {
        if (param_3 < param_1) goto joined_r0x80022f2a;
        if (param_3 <= param_1) {
          gp = 0x80b00;
          return 0;
        }
      }
    }
joined_r0x80022f16:
    if (iVar5 != 0) {
      return 1;
    }
    return 0xffffffff;
  }
joined_r0x80022f2a:
  if (iVar1 != 0) {
    gp = 0x80b00;
    return 0xffffffff;
  }
  return 1;
}



/* ram:80022f30 FUN_ram_80022f30 */

undefined4 FUN_ram_80022f30(uint param_1,uint param_2,uint param_3,uint param_4)

{
  int iVar1;
  uint uVar2;
  uint uVar3;
  int iVar4;
  int iVar5;
  uint uVar6;
  uint uVar7;
  
  gp = 0x80b00;
  uVar7 = param_2 >> 0x14 & 0x7ff;
  uVar3 = param_4 >> 0x14 & 0x7ff;
  uVar2 = param_2 & 0xfffff;
  uVar6 = param_4 & 0xfffff;
  iVar4 = -((int)param_2 >> 0x1f);
  iVar5 = -((int)param_4 >> 0x1f);
  if (((uVar7 == 0x7ff) && (uVar2 != 0 || param_1 != 0)) ||
     ((uVar3 == 0x7ff && (uVar6 != 0 || param_3 != 0)))) {
    return 2;
  }
  iVar1 = iVar4;
  if (uVar3 == 0) {
    if (uVar7 == 0 && (uVar2 == 0 && param_1 == 0)) {
      if (param_3 == 0 && uVar6 == 0) {
        gp = 0x80b00;
        return 0;
      }
      goto joined_r0x80022fb0;
    }
    if (param_3 == 0 && uVar6 == 0) goto joined_r0x80022fc4;
  }
  else if (uVar7 == 0 && (uVar2 == 0 && param_1 == 0)) goto joined_r0x80022fb0;
  if ((iVar5 == iVar4) && (iVar1 = iVar5, uVar7 <= uVar3)) {
    if (uVar3 <= uVar7) {
      iVar1 = iVar4;
      if (uVar6 < uVar2) goto joined_r0x80022fc4;
      iVar5 = iVar4;
      if (uVar2 == uVar6) {
        if (param_3 < param_1) goto joined_r0x80022fc4;
        if (param_3 <= param_1) {
          gp = 0x80b00;
          return 0;
        }
      }
    }
joined_r0x80022fb0:
    if (iVar5 != 0) {
      return 1;
    }
    return 0xffffffff;
  }
joined_r0x80022fc4:
  if (iVar1 != 0) {
    gp = 0x80b00;
    return 0xffffffff;
  }
  return 1;
}



/* ram:80022fca FUN_ram_80022fca */

undefined8 FUN_ram_80022fca(uint param_1,uint param_2,uint param_3,uint param_4)

{
  int iVar1;
  uint uVar2;
  uint uVar3;
  int iVar4;
  int iVar5;
  uint uVar6;
  int iVar7;
  uint uVar8;
  int iVar9;
  uint uVar10;
  uint uVar11;
  uint uVar12;
  uint uVar13;
  uint uVar14;
  uint uVar15;
  int iVar16;
  int iVar17;
  uint uVar18;
  
  gp = 0x80b00;
  uVar15 = param_2 >> 0x14 & 0x7ff;
  uVar3 = param_2 & 0xfffff;
  uVar14 = param_2 >> 0x1f;
  if (uVar15 == 0) {
    if (uVar3 == 0 && param_1 == 0) {
      uVar3 = 0;
      iVar16 = 0;
      uVar15 = 1;
      param_1 = 0;
      goto LAB_ram_8002301a;
    }
    if (uVar3 == 0) {
      iVar7 = FUN_ram_80024c3e();
      iVar5 = iVar7 + 0x15;
      iVar16 = iVar7 + 0x20;
      if (iVar5 < 0x1d) goto LAB_ram_800231ec;
      uVar3 = param_1 << (iVar7 - 8U & 0x1f);
      param_1 = 0;
    }
    else {
      iVar16 = FUN_ram_80024c3e(uVar3);
      iVar5 = iVar16 + -0xb;
LAB_ram_800231ec:
      uVar3 = param_1 >> (0x1dU - iVar5 & 0x1f) | uVar3 << (iVar16 - 8U & 0x1f);
      param_1 = param_1 << (iVar16 - 8U & 0x1f);
    }
    iVar16 = -0x3f3 - iVar16;
LAB_ram_80023018:
    uVar15 = 0;
  }
  else {
    if (uVar15 != 0x7ff) {
      uVar3 = param_1 >> 0x1d | uVar3 << 3 | 0x800000;
      param_1 = param_1 << 3;
      iVar16 = uVar15 - 0x3ff;
      goto LAB_ram_80023018;
    }
    if (uVar3 == 0 && param_1 == 0) {
      uVar3 = 0;
      iVar16 = 0x7ff;
      uVar15 = 2;
      param_1 = 0;
    }
    else {
      iVar16 = 0x7ff;
      uVar15 = 3;
    }
  }
LAB_ram_8002301a:
  uVar10 = param_4 >> 0x14 & 0x7ff;
  uVar2 = param_4 & 0xfffff;
  if (uVar10 == 0) {
    if (uVar2 == 0 && param_3 == 0) {
      uVar2 = 0;
      iVar7 = 0;
      uVar10 = 1;
      param_3 = 0;
      goto LAB_ram_80023050;
    }
    if (uVar2 == 0) {
      iVar5 = FUN_ram_80024c3e(param_3);
      iVar9 = iVar5 + 0x15;
      iVar7 = iVar5 + 0x20;
      if (iVar9 < 0x1d) goto LAB_ram_80023262;
      uVar2 = param_3 << (iVar5 - 8U & 0x1f);
      param_3 = 0;
    }
    else {
      iVar7 = FUN_ram_80024c3e(uVar2);
      iVar9 = iVar7 + -0xb;
LAB_ram_80023262:
      uVar2 = param_3 >> (0x1dU - iVar9 & 0x1f) | uVar2 << (iVar7 - 8U & 0x1f);
      param_3 = param_3 << (iVar7 - 8U & 0x1f);
    }
    iVar7 = -0x3f3 - iVar7;
LAB_ram_8002304e:
    uVar10 = 0;
  }
  else {
    if (uVar10 != 0x7ff) {
      uVar2 = param_3 >> 0x1d | uVar2 << 3 | 0x800000;
      iVar7 = uVar10 - 0x3ff;
      param_3 = param_3 << 3;
      goto LAB_ram_8002304e;
    }
    if (uVar2 == 0 && param_3 == 0) {
      uVar2 = 0;
      iVar7 = 0x7ff;
      uVar10 = 2;
      param_3 = 0;
    }
    else {
      iVar7 = 0x7ff;
      uVar10 = 3;
    }
  }
LAB_ram_80023050:
  uVar8 = uVar15 << 2 | uVar10;
  iVar5 = iVar16 + iVar7 + 1;
  uVar13 = uVar3;
  uVar6 = param_1;
  if (10 < uVar8) {
    if (uVar8 != 0xf) {
      if (uVar8 == 0xb) {
LAB_ram_800232e0:
        uVar13 = uVar2;
        uVar14 = param_4 >> 0x1f;
        uVar15 = uVar10;
        uVar6 = param_3;
      }
      goto LAB_ram_800232e2;
    }
LAB_ram_80023416:
    uVar3 = 0;
    uVar13 = 0x80000;
    iVar7 = 0x7ff;
    uVar14 = 0;
    goto LAB_ram_80023340;
  }
  uVar14 = (param_2 ^ param_4) >> 0x1f;
  if (uVar8 < 3) {
    uVar13 = uVar2;
    uVar15 = uVar10;
    uVar6 = param_3;
    if (uVar8 - 1 < 2) goto LAB_ram_800232e2;
LAB_ram_80023074:
    uVar15 = param_1 >> 0x10;
    uVar13 = param_3 >> 0x10;
    param_1 = param_1 & 0xffff;
    param_3 = param_3 & 0xffff;
    uVar10 = (param_1 * param_3 >> 0x10) + uVar13 * param_1 + uVar15 * param_3;
    iVar9 = uVar15 * uVar13;
    if (uVar10 < uVar15 * param_3) {
      iVar9 = iVar9 + 0x10000;
    }
    uVar6 = uVar2 >> 0x10;
    uVar2 = uVar2 & 0xffff;
    iVar1 = uVar15 * uVar6;
    uVar8 = (param_1 * uVar2 >> 0x10) + uVar6 * param_1 + uVar15 * uVar2;
    if (uVar8 < uVar15 * uVar2) {
      iVar1 = iVar1 + 0x10000;
    }
    uVar18 = uVar3 & 0xffff;
    uVar12 = uVar8 * 0x10000 + (param_1 * uVar2 & 0xffff);
    uVar3 = uVar3 >> 0x10;
    iVar4 = uVar13 * uVar3;
    uVar15 = (param_3 * uVar18 >> 0x10) + uVar13 * uVar18 + uVar3 * param_3;
    if (uVar15 < uVar3 * param_3) {
      iVar4 = iVar4 + 0x10000;
    }
    iVar17 = uVar6 * uVar3;
    uVar13 = (uVar2 * uVar18 >> 0x10) + uVar6 * uVar18 + uVar3 * uVar2;
    if (uVar13 < uVar3 * uVar2) {
      iVar17 = iVar17 + 0x10000;
    }
    uVar6 = iVar9 + (uVar10 >> 0x10) + uVar12;
    uVar11 = uVar13 * 0x10000 + (uVar2 * uVar18 & 0xffff);
    uVar3 = iVar1 + (uVar8 >> 0x10) + uVar11;
    uVar8 = (uVar6 < uVar12) + uVar3;
    uVar12 = uVar15 * 0x10000 + (param_3 * uVar18 & 0xffff) + uVar6;
    uVar15 = uVar8 + (uVar15 >> 0x10) + iVar4;
    uVar2 = (uVar12 < uVar6) + uVar15;
    iVar17 = (uint)(uVar15 < uVar8 || uVar2 < uVar15) +
             (uint)(uVar3 < uVar11 || uVar8 < uVar3) + (uVar13 >> 0x10) + iVar17;
    uVar3 = (uint)((uVar12 & 0x7fffff) != 0 || uVar10 * 0x10000 + (param_1 * param_3 & 0xffff) != 0)
    ;
    uVar6 = uVar3 | uVar12 >> 0x17 | uVar2 * 0x200;
    uVar13 = uVar2 >> 0x17 | iVar17 * 0x200;
    iVar16 = iVar16 + iVar7;
    if (iVar17 * 0x10000 < 0) {
      uVar6 = (uVar2 >> 0x17) << 0x1f | uVar6 >> 1 | uVar3 | uVar12 >> 0x17 & 1;
      uVar13 = uVar13 >> 1;
      iVar16 = iVar5;
    }
LAB_ram_800232f4:
    iVar7 = iVar16 + 0x3ff;
    if (iVar7 < 1) {
      uVar3 = 1 - iVar7;
      if ((int)uVar3 < 0x39) {
        if ((int)uVar3 < 0x20) {
          uVar15 = uVar13 << (iVar16 + 0x41eU & 0x1f) | uVar6 >> (uVar3 & 0x1f) |
                   (uint)(uVar6 << (iVar16 + 0x41eU & 0x1f) != 0);
          uVar13 = uVar13 >> (uVar3 & 0x1f);
        }
        else {
          iVar5 = 0;
          if (uVar3 != 0x20) {
            iVar5 = uVar13 << (iVar16 + 0x43eU & 0x1f);
          }
          uVar15 = uVar13 >> (-iVar7 - 0x1fU & 0x1f) | (uint)(iVar5 != 0 || uVar6 != 0);
          uVar13 = 0;
        }
        uVar3 = uVar15;
        if (((uVar15 & 7) != 0) && ((uVar15 & 0xf) != 4)) {
          uVar3 = uVar15 + 4;
          uVar13 = uVar13 + (uVar3 < uVar15);
        }
        if ((int)(uVar13 << 8) < 0) {
          uVar13 = 0;
          uVar3 = 0;
          iVar7 = 1;
          goto LAB_ram_80023340;
        }
        uVar3 = uVar13 << 0x1d | uVar3 >> 3;
        uVar13 = uVar13 >> 3;
      }
      else {
LAB_ram_80023426:
        uVar13 = 0;
        uVar3 = 0;
      }
      iVar7 = 0;
      goto LAB_ram_80023340;
    }
    uVar3 = uVar6;
    if (((uVar6 & 7) != 0) && ((uVar6 & 0xf) != 4)) {
      uVar3 = uVar6 + 4;
      uVar13 = uVar13 + (uVar3 < uVar6);
    }
    if ((int)(uVar13 << 7) < 0) {
      uVar13 = uVar13 & 0xfeffffff;
      iVar7 = iVar16 + 0x400;
    }
    if (iVar7 < 0x7ff) {
      uVar3 = uVar13 << 0x1d | uVar3 >> 3;
      uVar13 = uVar13 >> 3;
      goto LAB_ram_80023340;
    }
  }
  else {
    uVar8 = 1 << (uVar15 << 2 | uVar10);
    if ((uVar8 & 0x530) == 0) {
      if ((uVar8 & 0x240) != 0) goto LAB_ram_80023416;
      if ((uVar8 & 0x88) != 0) goto LAB_ram_800232e0;
      goto LAB_ram_80023074;
    }
LAB_ram_800232e2:
    if (uVar15 != 2) {
      if (uVar15 == 3) goto LAB_ram_80023416;
      iVar16 = iVar5;
      if (uVar15 != 1) goto LAB_ram_800232f4;
      goto LAB_ram_80023426;
    }
  }
  uVar13 = 0;
  uVar3 = 0;
  iVar7 = 0x7ff;
LAB_ram_80023340:
  return CONCAT44(iVar7 << 0x14 | uVar13 & 0xfffff | uVar14 << 0x1f,uVar3);
}



/* ram:80023434 FUN_ram_80023434 */

undefined8 FUN_ram_80023434(uint param_1,uint param_2,uint param_3,uint param_4)

{
  bool bVar1;
  uint uVar2;
  uint uVar3;
  uint uVar4;
  uint uVar5;
  uint uVar6;
  uint uVar7;
  uint uVar8;
  uint uVar9;
  uint uVar10;
  int iVar11;
  uint uVar12;
  uint uVar13;
  
  gp = 0x80b00;
  uVar13 = param_2 >> 0x14 & 0x7ff;
  uVar8 = param_1 >> 0x1d | (param_2 & 0xfffff) << 3;
  param_2 = param_2 >> 0x1f;
  uVar12 = param_4 >> 0x14 & 0x7ff;
  uVar2 = param_1 * 8;
  uVar5 = param_4 >> 0x1f;
  uVar7 = param_3 >> 0x1d | (param_4 & 0xfffff) << 3;
  uVar3 = param_3 * 8;
  if ((uVar12 != 0x7ff) || (uVar7 == 0 && uVar3 == 0)) {
    uVar5 = uVar5 ^ 1;
  }
  uVar10 = uVar13 - uVar12;
  uVar4 = uVar2;
  uVar6 = uVar13;
  uVar9 = uVar8;
  if (uVar5 == param_2) {
    if ((int)uVar10 < 1) {
      if (uVar10 == 0) {
        uVar6 = uVar13 + 1;
        if ((uVar6 & 0x7fe) == 0) {
          if (uVar13 != 0) {
            uVar4 = uVar3;
            uVar9 = uVar7;
            if ((uVar8 != 0 || uVar2 != 0) &&
               (uVar4 = uVar2, uVar9 = uVar8, uVar3 != 0 || uVar7 != 0)) goto LAB_ram_80023698;
            goto LAB_ram_800234c6;
          }
          uVar4 = uVar3;
          uVar9 = uVar7;
          uVar6 = uVar13;
          if ((uVar8 != 0 || uVar2 != 0) && (uVar4 = uVar2, uVar9 = uVar8, uVar7 != 0 || uVar3 != 0)
             ) {
            uVar4 = uVar3 + uVar2;
            uVar9 = uVar7 + uVar8 + (uint)(uVar4 < uVar2);
            if ((int)(uVar9 * 0x100) < 0) {
              uVar9 = uVar9 & 0xff7fffff;
              uVar6 = 1;
            }
          }
        }
        else {
          if (uVar6 == 0x7ff) {
            uVar13 = 0x7ff;
            goto LAB_ram_800239c4;
          }
          uVar7 = uVar7 + uVar8 + (uint)(uVar3 + uVar2 < uVar2);
          uVar4 = uVar7 * -0x80000000 | uVar3 + uVar2 >> 1;
          uVar9 = uVar7 >> 1;
        }
      }
      else {
        uVar6 = uVar12 - uVar13;
        if (uVar13 == 0) {
          uVar4 = uVar3;
          uVar9 = uVar7;
          if (uVar8 == 0 && uVar2 == 0) goto LAB_ram_80023670;
          if (uVar6 - 1 == 0) goto LAB_ram_800234ac;
          bVar1 = uVar6 != 0x7ff;
          uVar6 = uVar6 - 1;
          if (bVar1) goto LAB_ram_800235b8;
        }
        else {
          uVar4 = uVar3;
          uVar9 = uVar7;
          if (uVar12 != 0x7ff) {
            uVar8 = uVar8 | 0x800000;
LAB_ram_800235b8:
            if ((int)uVar6 < 0x39) {
              if (0x1f < (int)uVar6) {
                iVar11 = 0;
                if (uVar6 != 0x20) {
                  iVar11 = uVar8 << (0x40 - uVar6 & 0x1f);
                }
                uVar5 = uVar8 >> (uVar6 - 0x20 & 0x1f) | (uint)(iVar11 != 0 || uVar2 != 0);
                goto LAB_ram_80023626;
              }
              uVar5 = uVar8 << (0x20 - uVar6 & 0x1f) | uVar2 >> (uVar6 & 0x1f) |
                      (uint)(uVar2 << (0x20 - uVar6 & 0x1f) != 0);
              uVar8 = uVar8 >> (uVar6 & 0x1f);
            }
            else {
              uVar5 = (uint)(uVar8 != 0 || uVar2 != 0);
LAB_ram_80023626:
              uVar8 = 0;
            }
            uVar4 = uVar3 + uVar5;
            uVar9 = uVar8 + uVar7 + (uint)(uVar4 < uVar5);
            goto LAB_ram_8002351a;
          }
        }
LAB_ram_800234c6:
        uVar6 = 0x7ff;
      }
    }
    else {
      if (uVar12 == 0) {
        uVar6 = uVar10;
        if (uVar7 == 0 && uVar3 == 0) goto LAB_ram_80023670;
        if (uVar10 - 1 != 0) {
          bVar1 = uVar10 == 0x7ff;
          uVar10 = uVar10 - 1;
          if (bVar1) goto LAB_ram_800234c6;
          goto LAB_ram_800234dc;
        }
LAB_ram_800234ac:
        uVar4 = uVar3 + uVar2;
        uVar9 = uVar7 + uVar8 + (uint)(uVar4 < uVar2);
        uVar12 = 1;
      }
      else {
        if (uVar13 == 0x7ff) goto LAB_ram_80023670;
        uVar7 = uVar7 | 0x800000;
LAB_ram_800234dc:
        if ((int)uVar10 < 0x39) {
          if (0x1f < (int)uVar10) {
            iVar11 = 0;
            if (uVar10 != 0x20) {
              iVar11 = uVar7 << (0x40 - uVar10 & 0x1f);
            }
            uVar5 = uVar7 >> (uVar10 - 0x20 & 0x1f) | (uint)(iVar11 != 0 || uVar3 != 0);
            goto LAB_ram_80023572;
          }
          uVar5 = uVar7 << (0x20 - uVar10 & 0x1f) | uVar3 >> (uVar10 & 0x1f) |
                  (uint)(uVar3 << (0x20 - uVar10 & 0x1f) != 0);
          uVar7 = uVar7 >> (uVar10 & 0x1f);
        }
        else {
          uVar5 = (uint)(uVar7 != 0 || uVar3 != 0);
LAB_ram_80023572:
          uVar7 = 0;
        }
        uVar4 = uVar2 + uVar5;
        uVar9 = uVar7 + uVar8 + (uint)(uVar4 < uVar5);
        uVar12 = uVar13;
      }
LAB_ram_8002351a:
      uVar6 = uVar12;
      if ((int)(uVar9 << 8) < 0) {
        uVar13 = uVar12 + 1;
        if (uVar13 == 0x7ff) {
LAB_ram_800239c4:
          uVar9 = 0;
          uVar7 = 0;
          goto LAB_ram_800239da;
        }
        uVar4 = (uVar9 & 0xff7fffff) << 0x1f | uVar4 >> 1 | uVar4 & 1;
        uVar9 = (uVar9 & 0xff7fffff) >> 1;
        uVar6 = uVar13;
      }
    }
  }
  else {
    if ((int)uVar10 < 1) {
      if (uVar10 != 0) {
        uVar6 = uVar12 - uVar13;
        if (uVar13 == 0) {
          param_2 = uVar5;
          uVar4 = uVar3;
          uVar9 = uVar7;
          if (uVar8 == 0 && uVar2 == 0) goto LAB_ram_80023670;
          if (uVar6 - 1 == 0) {
            uVar4 = uVar3 + param_1 * -8;
            uVar9 = (uVar7 - uVar8) - (uint)(uVar3 < uVar4);
            goto LAB_ram_800236f0;
          }
          bVar1 = uVar6 != 0x7ff;
          uVar6 = uVar6 - 1;
          if (bVar1) goto LAB_ram_800237ea;
        }
        else if (uVar12 != 0x7ff) {
          uVar8 = uVar8 | 0x800000;
LAB_ram_800237ea:
          if ((int)uVar6 < 0x39) {
            if (0x1f < (int)uVar6) {
              iVar11 = 0;
              if (uVar6 != 0x20) {
                iVar11 = uVar8 << (0x40 - uVar6 & 0x1f);
              }
              uVar4 = uVar8 >> (uVar6 - 0x20 & 0x1f) | (uint)(iVar11 != 0 || uVar2 != 0);
              goto LAB_ram_8002385c;
            }
            uVar4 = uVar8 << (0x20 - uVar6 & 0x1f) | uVar2 >> (uVar6 & 0x1f) |
                    (uint)(uVar2 << (0x20 - uVar6 & 0x1f) != 0);
            uVar8 = uVar8 >> (uVar6 & 0x1f);
          }
          else {
            uVar4 = (uint)(uVar2 != 0 || uVar8 != 0);
LAB_ram_8002385c:
            uVar8 = 0;
          }
          uVar4 = uVar3 - uVar4;
          uVar9 = (uVar7 - uVar8) - (uint)(uVar3 < uVar4);
          goto LAB_ram_80023740;
        }
        param_2 = uVar5;
        uVar4 = uVar3;
        uVar9 = uVar7;
        uVar6 = 0x7ff;
        goto LAB_ram_80023670;
      }
      if ((uVar13 + 1 & 0x7fe) == 0) {
        if (uVar13 == 0) {
          if (uVar8 == 0 && uVar2 == 0) {
            param_2 = uVar5;
            uVar4 = uVar3;
            uVar9 = uVar7;
            if (uVar7 == 0 && uVar3 == 0) goto LAB_ram_80023960;
          }
          else if (uVar7 != 0 || uVar3 != 0) {
            uVar4 = uVar2 + param_3 * -8;
            uVar9 = (uVar8 - uVar7) - (uint)(uVar2 < uVar4);
            if ((int)(uVar9 * 0x100) < 0) {
              uVar4 = uVar3 + param_1 * -8;
              param_2 = uVar5;
              uVar9 = (uVar7 - uVar8) - (uint)(uVar3 < uVar4);
            }
            else if (uVar4 == 0 && uVar9 == 0) {
              uVar9 = 0;
              param_2 = 0;
              uVar7 = 0;
              goto LAB_ram_800239da;
            }
          }
          goto LAB_ram_80023670;
        }
        if (uVar8 == 0 && uVar2 == 0) {
          param_2 = uVar5;
          uVar4 = uVar3;
          uVar9 = uVar7;
          if (uVar7 == 0 && uVar3 == 0) {
LAB_ram_80023698:
            param_2 = 0;
            uVar9 = 0x400000;
            uVar7 = 0;
            uVar13 = 0x7ff;
            goto LAB_ram_800239da;
          }
        }
        else if (uVar7 != 0 || uVar3 != 0) goto LAB_ram_80023698;
        goto LAB_ram_800234c6;
      }
      uVar4 = uVar2 + param_3 * -8;
      uVar9 = (uVar8 - uVar7) - (uint)(uVar2 < uVar4);
      if ((int)(uVar9 * 0x100) < 0) {
        uVar4 = uVar3 + param_1 * -8;
        uVar9 = (uVar7 - uVar8) - (uint)(uVar3 < uVar4);
        param_2 = uVar5;
      }
      else if (uVar4 == 0 && uVar9 == 0) {
        uVar13 = 0;
LAB_ram_80023960:
        param_2 = 0;
        goto LAB_ram_800239c4;
      }
    }
    else {
      uVar5 = param_2;
      if (uVar12 == 0) {
        uVar6 = uVar10;
        if (uVar7 == 0 && uVar3 == 0) goto LAB_ram_80023670;
        if (uVar10 - 1 != 0) {
          bVar1 = uVar10 == 0x7ff;
          uVar10 = uVar10 - 1;
          if (bVar1) goto LAB_ram_800234c6;
          goto LAB_ram_800236fc;
        }
        uVar4 = uVar2 + param_3 * -8;
        uVar9 = (uVar8 - uVar7) - (uint)(uVar2 < uVar4);
LAB_ram_800236f0:
        uVar12 = 1;
      }
      else {
        if (uVar13 == 0x7ff) goto LAB_ram_80023670;
        uVar7 = uVar7 | 0x800000;
LAB_ram_800236fc:
        if ((int)uVar10 < 0x39) {
          if (0x1f < (int)uVar10) {
            iVar11 = 0;
            if (uVar10 != 0x20) {
              iVar11 = uVar7 << (0x40 - uVar10 & 0x1f);
            }
            uVar4 = uVar7 >> (uVar10 - 0x20 & 0x1f) | (uint)(iVar11 != 0 || uVar3 != 0);
            goto LAB_ram_80023790;
          }
          uVar4 = uVar7 << (0x20 - uVar10 & 0x1f) | uVar3 >> (uVar10 & 0x1f) |
                  (uint)(uVar3 << (0x20 - uVar10 & 0x1f) != 0);
          uVar7 = uVar7 >> (uVar10 & 0x1f);
        }
        else {
          uVar4 = (uint)(uVar3 != 0 || uVar7 != 0);
LAB_ram_80023790:
          uVar7 = 0;
        }
        uVar4 = uVar2 - uVar4;
        uVar9 = (uVar8 - uVar7) - (uint)(uVar2 < uVar4);
        uVar12 = uVar13;
      }
LAB_ram_80023740:
      param_2 = uVar5;
      uVar6 = uVar12;
      if (-1 < (int)(uVar9 << 8)) goto LAB_ram_80023670;
      uVar9 = uVar9 & 0x7fffff;
      uVar13 = uVar12;
    }
    if (uVar9 == 0) {
      iVar11 = FUN_ram_80024c3e(uVar4);
      uVar7 = iVar11 + 0x18;
      if ((int)uVar7 < 0x20) goto LAB_ram_80023912;
      uVar9 = uVar4 << (iVar11 - 8U & 0x1f);
      uVar4 = 0;
    }
    else {
      iVar11 = FUN_ram_80024c3e(uVar9);
      uVar7 = iVar11 - 8;
LAB_ram_80023912:
      uVar9 = uVar4 >> (0x20 - uVar7 & 0x1f) | uVar9 << (uVar7 & 0x1f);
      uVar4 = uVar4 << (uVar7 & 0x1f);
    }
    if ((int)uVar7 < (int)uVar13) {
      uVar9 = uVar9 & 0xff7fffff;
      uVar6 = uVar13 - uVar7;
    }
    else {
      uVar8 = (uVar7 - uVar13) + 1;
      if ((int)uVar8 < 0x20) {
        uVar4 = uVar9 << (0x20 - uVar8 & 0x1f) | uVar4 >> (uVar8 & 0x1f) |
                (uint)(uVar4 << (0x20 - uVar8 & 0x1f) != 0);
        uVar9 = uVar9 >> (uVar8 & 0x1f);
      }
      else {
        iVar11 = 0;
        if (uVar8 != 0x20) {
          iVar11 = uVar9 << (0x40 - uVar8 & 0x1f);
        }
        uVar4 = uVar9 >> ((uVar7 - uVar13) - 0x1f & 0x1f) | (uint)(iVar11 != 0 || uVar4 != 0);
        uVar9 = 0;
      }
      uVar6 = 0;
    }
  }
LAB_ram_80023670:
  uVar7 = uVar4;
  uVar13 = uVar6;
  if (((uVar4 & 7) != 0) && ((uVar4 & 0xf) != 4)) {
    uVar7 = uVar4 + 4;
    uVar9 = uVar9 + (uVar7 < uVar4);
  }
LAB_ram_800239da:
  if ((int)(uVar9 << 8) < 0) {
    uVar13 = uVar13 + 1;
    if (uVar13 == 0x7ff) {
      uVar9 = 0;
      uVar7 = 0;
    }
    else {
      uVar9 = uVar9 & 0xff7fffff;
    }
  }
  uVar7 = uVar9 << 0x1d | uVar7 >> 3;
  uVar8 = uVar9 >> 3;
  if (uVar13 == 0x7ff) {
    uVar8 = 0;
    bVar1 = uVar7 != 0;
    uVar7 = 0;
    if (bVar1 || uVar9 >> 3 != 0) {
      uVar8 = 0x80000;
      uVar7 = 0;
      param_2 = 0;
    }
  }
  return CONCAT44(uVar8 & 0xfffff | (uVar13 & 0x7ff) << 0x14 | param_2 << 0x1f,uVar7);
}



/* ram:80023a44 FUN_ram_80023a44 */

bool FUN_ram_80023a44(int param_1,uint param_2,int param_3,uint param_4)

{
  bool bVar1;
  
  gp = 0x80b00;
  if ((((~(param_2 >> 0x14) & 0x7ff) != 0) ||
      (bVar1 = true, (param_2 & 0xfffff) == 0 && param_1 == 0)) &&
     (bVar1 = false, (param_4 >> 0x14 & 0x7ff) == 0x7ff)) {
    bVar1 = (param_4 & 0xfffff) != 0 || param_3 != 0;
  }
  return bVar1;
}



/* ram:80023a7c FUN_ram_80023a7c */

uint FUN_ram_80023a7c(uint param_1,uint param_2)

{
  uint uVar1;
  uint uVar2;
  
  gp = 0x80b00;
  uVar1 = param_2 >> 0x14 & 0x7ff;
  if (uVar1 < 0x3ff) {
    uVar2 = 0;
  }
  else {
    if (0x41d < uVar1) {
      return -((int)param_2 >> 0x1f) + 0x7fffffff;
    }
    uVar2 = param_2 & 0xfffff | 0x100000;
    if ((int)(0x433 - uVar1) < 0x20) {
      uVar2 = param_1 >> (0x433 - uVar1 & 0x1f) | uVar2 << (uVar1 - 0x413 & 0x1f);
    }
    else {
      uVar2 = uVar2 >> (0x413 - uVar1 & 0x1f);
    }
    if (-((int)param_2 >> 0x1f) != 0) {
      return -uVar2;
    }
  }
  return uVar2;
}



/* ram:80023ae0 FUN_ram_80023ae0 */

uint FUN_ram_80023ae0(uint param_1,uint param_2)

{
  uint uVar1;
  uint uVar2;
  uint uVar3;
  
  gp = 0x80b00;
  uVar3 = param_2 >> 0x14 & 0x7ff;
  uVar2 = -((int)param_2 >> 0x1f);
  if (uVar3 < 0x3ff) {
    uVar1 = 0;
  }
  else {
    uVar1 = uVar2 - 1;
    if (((int)uVar3 < (int)((uVar2 ^ 1) + 0x41e)) && (uVar1 = 0, uVar2 == 0)) {
      uVar2 = param_2 & 0xfffff | 0x100000;
      if ((int)(0x433 - uVar3) < 0x20) {
        return param_1 >> (0x433 - uVar3 & 0x1f) | uVar2 << (uVar3 - 0x413 & 0x1f);
      }
      return uVar2 >> (0x413 - uVar3 & 0x1f);
    }
  }
  return uVar1;
}



/* ram:80023b44 FUN_ram_80023b44 */

undefined8 FUN_ram_80023b44(uint param_1)

{
  uint uVar1;
  int iVar2;
  int iVar3;
  uint uVar4;
  
  gp = 0x80b00;
  if (param_1 == 0) {
    iVar3 = 0;
    uVar4 = 0;
    param_1 = 0;
  }
  else {
    uVar1 = ((int)param_1 >> 0x1f ^ param_1) - ((int)param_1 >> 0x1f);
    param_1 = param_1 >> 0x1f;
    iVar2 = FUN_ram_80024c3e(uVar1);
    iVar3 = 0x41e - iVar2;
    if (iVar2 < 0xb) {
      uVar4 = uVar1 >> (0xbU - iVar2 & 0x1f);
      iVar2 = uVar1 << (iVar2 + 0x15U & 0x1f);
      goto LAB_ram_80023b7e;
    }
    uVar4 = uVar1 << (iVar2 - 0xbU & 0x1f);
  }
  iVar2 = 0;
LAB_ram_80023b7e:
  return CONCAT44(iVar3 << 0x14 | uVar4 & 0xfffff | param_1 << 0x1f,iVar2);
}



/* ram:80023bac FUN_ram_80023bac */

undefined8 FUN_ram_80023bac(uint param_1)

{
  int iVar1;
  int iVar2;
  uint uVar3;
  
  gp = 0x80b00;
  if (param_1 == 0) {
    uVar3 = 0;
    iVar2 = 0;
    iVar1 = 0;
  }
  else {
    iVar1 = FUN_ram_80024c3e();
    iVar2 = 0x41e - iVar1;
    if (iVar1 < 0xb) {
      uVar3 = param_1 >> (0xbU - iVar1 & 0x1f);
      iVar1 = param_1 << (iVar1 + 0x15U & 0x1f);
    }
    else {
      uVar3 = param_1 << (iVar1 - 0xbU & 0x1f);
      iVar1 = 0;
    }
  }
  return CONCAT44(iVar2 << 0x14 | uVar3 & 0xfffff,iVar1);
}



/* ram:80023bfa FUN_ram_80023bfa */

uint FUN_ram_80023bfa(uint param_1,uint param_2)

{
  bool bVar1;
  uint uVar2;
  uint uVar3;
  uint uVar4;
  int iVar5;
  uint uVar6;
  uint uVar7;
  uint uVar8;
  uint uVar9;
  uint uVar10;
  uint uVar11;
  uint uVar12;
  
  gp = 0x80b00;
  uVar6 = param_1 & 0x7fffff;
  uVar3 = param_1 >> 0x1f;
  uVar4 = uVar6 * 8;
  uVar8 = param_2 & 0x7fffff;
  uVar7 = param_2 >> 0x17 & 0xff;
  uVar12 = param_1 >> 0x17 & 0xff;
  param_2 = param_2 >> 0x1f;
  uVar10 = uVar8 * 8;
  uVar9 = uVar12 - uVar7;
  uVar2 = uVar3;
  uVar11 = uVar4;
  if (uVar3 == param_2) {
    if ((int)uVar9 < 1) {
      if (uVar9 == 0) {
        uVar7 = uVar12 + 1;
        if ((uVar7 & 0xfe) == 0) {
          if (uVar12 != 0) {
            if (uVar6 != 0) {
LAB_ram_80023d3a:
              uVar10 = uVar4;
              if (uVar8 != 0) goto LAB_ram_80023e50;
            }
            goto LAB_ram_80023cc4;
          }
          uVar11 = uVar10;
          if (((uVar6 != 0) && (uVar11 = uVar4, uVar8 != 0)) &&
             (uVar11 = uVar10 + uVar4, (int)(uVar11 * 0x20) < 0)) {
            uVar11 = uVar11 & 0xfbffffff;
            uVar12 = 1;
          }
        }
        else {
          if (uVar7 == 0xff) {
            uVar12 = 0xff;
LAB_ram_80023eb6:
            uVar10 = 0;
            goto LAB_ram_80023eb8;
          }
          uVar11 = uVar10 + uVar4 >> 1;
          uVar12 = uVar7;
        }
      }
      else {
        uVar8 = uVar7 - uVar12;
        if (uVar12 == 0) {
          uVar11 = uVar10;
          uVar12 = uVar8;
          if (uVar6 == 0) goto LAB_ram_80023d22;
          if (uVar8 - 1 == 0) goto LAB_ram_80023c44;
          bVar1 = uVar8 != 0xff;
          uVar8 = uVar8 - 1;
          if (bVar1) goto LAB_ram_80023cda;
        }
        else if (uVar7 != 0xff) {
          uVar4 = uVar4 | 0x4000000;
LAB_ram_80023cda:
          uVar11 = 1;
          if ((int)uVar8 < 0x1c) {
            uVar11 = (uint)(uVar4 << (0x20 - uVar8 & 0x1f) != 0) | uVar4 >> (uVar8 & 0x1f);
          }
          uVar11 = uVar10 + uVar11;
          goto LAB_ram_80023c86;
        }
LAB_ram_80023cc4:
        uVar2 = uVar3;
        uVar11 = uVar10;
        uVar12 = 0xff;
      }
    }
    else if (uVar7 == 0) {
      if (uVar8 != 0) {
        uVar9 = uVar12 - 1;
        if (uVar9 == 0) {
LAB_ram_80023c44:
          uVar11 = uVar10 + uVar4;
          uVar7 = 1;
          goto LAB_ram_80023c86;
        }
        if (uVar12 != 0xff) goto LAB_ram_80023c64;
      }
    }
    else if (uVar12 != 0xff) {
      uVar10 = uVar10 | 0x4000000;
LAB_ram_80023c64:
      uVar11 = 1;
      if ((int)uVar9 < 0x1c) {
        uVar11 = uVar10 >> (uVar9 & 0x1f) | (uint)(uVar10 << (0x20 - uVar9 & 0x1f) != 0);
      }
      uVar11 = uVar11 + uVar4;
      uVar7 = uVar12;
LAB_ram_80023c86:
      uVar12 = uVar7;
      if ((int)(uVar11 << 5) < 0) {
        uVar12 = uVar7 + 1;
        if (uVar12 == 0xff) goto LAB_ram_80023eb6;
        uVar11 = uVar11 >> 1 & 0x7dffffff | uVar11 & 1;
      }
    }
  }
  else if ((int)uVar9 < 1) {
    if (uVar9 == 0) {
      if ((uVar12 + 1 & 0xfe) == 0) {
        if (uVar12 != 0) {
          if (uVar6 != 0) goto LAB_ram_80023d3a;
          uVar3 = param_2;
          if (uVar8 != 0) goto LAB_ram_80023cc4;
LAB_ram_80023e50:
          uVar3 = 0;
          uVar10 = 0x2000000;
          uVar12 = 0xff;
          goto LAB_ram_80023eb8;
        }
        if (uVar6 == 0) {
          uVar2 = param_2;
          uVar11 = uVar10;
          if (uVar8 == 0) {
LAB_ram_80023e26:
            uVar3 = 0;
            goto LAB_ram_80023eb8;
          }
        }
        else if (uVar8 != 0) {
          uVar4 = uVar4 + uVar8 * -8;
          uVar2 = param_2;
          uVar11 = uVar10 + uVar6 * -8;
          if ((-1 < (int)(uVar4 * 0x20)) && (uVar2 = uVar3, uVar11 = uVar4, uVar4 == 0)) {
            uVar10 = 0;
            goto LAB_ram_80023e26;
          }
        }
      }
      else {
        uVar11 = uVar4 + uVar8 * -8;
        if ((int)(uVar11 * 0x20) < 0) {
          uVar11 = uVar10 + uVar6 * -8;
          uVar3 = param_2;
        }
        else if (uVar11 == 0) {
          uVar10 = 0;
          uVar12 = 0;
          goto LAB_ram_80023e26;
        }
LAB_ram_80023e6e:
        iVar5 = FUN_ram_80024c3e(uVar11);
        uVar10 = iVar5 - 5;
        uVar11 = uVar11 << (uVar10 & 0x1f);
        uVar2 = uVar3;
        if ((int)uVar10 < (int)uVar12) {
          uVar11 = uVar11 & 0xfbffffff;
          uVar12 = uVar12 - uVar10;
        }
        else {
          uVar10 = (uVar10 - uVar12) + 1;
          uVar11 = uVar11 >> (uVar10 & 0x1f) | (uint)(uVar11 << (0x20 - uVar10 & 0x1f) != 0);
          uVar12 = 0;
        }
      }
    }
    else {
      uVar3 = uVar7 - uVar12;
      if (uVar12 == 0) {
        uVar2 = param_2;
        uVar11 = uVar10;
        uVar12 = uVar3;
        if (uVar6 == 0) goto LAB_ram_80023d22;
        if (uVar3 - 1 == 0) {
          uVar11 = uVar10 + uVar6 * -8;
          goto LAB_ram_80023d66;
        }
        bVar1 = uVar3 != 0xff;
        uVar3 = uVar3 - 1;
        if (bVar1) goto LAB_ram_80023dee;
      }
      else if (uVar7 != 0xff) {
        uVar4 = uVar4 | 0x4000000;
LAB_ram_80023dee:
        uVar11 = 1;
        if ((int)uVar3 < 0x1c) {
          uVar11 = uVar4 >> (uVar3 & 0x1f) | (uint)(uVar4 << (0x20 - uVar3 & 0x1f) != 0);
        }
        uVar11 = uVar10 - uVar11;
        goto LAB_ram_80023d94;
      }
      uVar2 = param_2;
      uVar11 = uVar10;
      uVar12 = 0xff;
    }
  }
  else {
    param_2 = uVar3;
    if (uVar7 == 0) {
      if (uVar8 != 0) {
        uVar9 = uVar12 - 1;
        if (uVar9 == 0) {
          uVar11 = uVar4 + uVar8 * -8;
LAB_ram_80023d66:
          uVar7 = 1;
          goto LAB_ram_80023d94;
        }
        if (uVar12 != 0xff) goto LAB_ram_80023d72;
      }
    }
    else if (uVar12 != 0xff) {
      uVar10 = uVar10 | 0x4000000;
LAB_ram_80023d72:
      uVar11 = 1;
      if ((int)uVar9 < 0x1c) {
        uVar11 = uVar10 >> (uVar9 & 0x1f) | (uint)(uVar10 << (0x20 - uVar9 & 0x1f) != 0);
      }
      uVar11 = uVar4 - uVar11;
      uVar7 = uVar12;
LAB_ram_80023d94:
      uVar2 = param_2;
      uVar12 = uVar7;
      if ((int)(uVar11 << 5) < 0) {
        uVar11 = uVar11 & 0x3ffffff;
        uVar3 = param_2;
        goto LAB_ram_80023e6e;
      }
    }
  }
LAB_ram_80023d22:
  uVar3 = uVar2;
  uVar10 = uVar11;
  if (((uVar11 & 7) != 0) && ((uVar11 & 0xf) != 4)) {
    uVar10 = uVar11 + 4;
  }
LAB_ram_80023eb8:
  if ((int)(uVar10 << 5) < 0) {
    uVar12 = uVar12 + 1;
    if (uVar12 == 0xff) {
      uVar10 = 0;
    }
    else {
      uVar10 = uVar10 & 0xfbffffff;
    }
  }
  uVar10 = uVar10 >> 3;
  if ((uVar12 == 0xff) && (uVar10 != 0)) {
    uVar10 = 0x400000;
    uVar3 = 0;
  }
  return uVar3 << 0x1f | uVar10 & 0x7fffff | (uVar12 & 0xff) << 0x17;
}



/* ram:80023f10 FUN_ram_80023f10 */

uint FUN_ram_80023f10(uint param_1,uint param_2)

{
  uint uVar1;
  uint uVar2;
  int iVar3;
  uint uVar4;
  uint uVar5;
  uint uVar6;
  int iVar7;
  uint uVar8;
  uint uVar9;
  uint uVar10;
  
  gp = 0x80b00;
  uVar2 = param_1 >> 0x17 & 0xff;
  uVar9 = param_1 & 0x7fffff;
  if (uVar2 == 0) {
    if (uVar9 != 0) {
      iVar3 = FUN_ram_80024c3e(uVar9);
      uVar9 = uVar9 << (iVar3 - 5U & 0x1f);
      iVar3 = -0x76 - iVar3;
      goto LAB_ram_80023f4e;
    }
    iVar3 = 0;
    uVar2 = 1;
  }
  else if (uVar2 == 0xff) {
    uVar2 = 2;
    iVar3 = 0xff;
    if (uVar9 != 0) {
      uVar2 = 3;
      iVar3 = 0xff;
    }
  }
  else {
    uVar9 = uVar9 << 3 | 0x4000000;
    iVar3 = uVar2 - 0x7f;
LAB_ram_80023f4e:
    uVar2 = 0;
  }
  uVar6 = param_2 >> 0x17 & 0xff;
  uVar1 = param_2 & 0x7fffff;
  uVar10 = param_2 >> 0x1f;
  if (uVar6 == 0) {
    if (uVar1 != 0) {
      iVar7 = FUN_ram_80024c3e(uVar1);
      uVar1 = uVar1 << (iVar7 - 5U & 0x1f);
      iVar7 = -0x76 - iVar7;
      goto LAB_ram_80023f78;
    }
    iVar7 = 0;
    uVar6 = 1;
  }
  else if (uVar6 == 0xff) {
    uVar6 = 2;
    iVar7 = 0xff;
    if (uVar1 != 0) {
      uVar6 = 3;
      iVar7 = 0xff;
    }
  }
  else {
    uVar1 = uVar1 << 3 | 0x4000000;
    iVar7 = uVar6 - 0x7f;
LAB_ram_80023f78:
    uVar6 = 0;
  }
  iVar3 = iVar3 - iVar7;
  uVar4 = (param_1 ^ param_2) >> 0x1f;
  switch(uVar2 << 2 | uVar6) {
  case 1:
  case 8:
  case 9:
    goto switchD_ram_80023f9c_caseD_1;
  case 2:
  case 4:
  case 6:
    goto switchD_ram_80023f9c_caseD_2;
  case 3:
  case 7:
  case 0xb:
    break;
  case 5:
  case 10:
  case 0xf:
    uVar1 = 0x400000;
    uVar10 = 0;
    uVar6 = 3;
    break;
  case 0xc:
  case 0xd:
  case 0xe:
    uVar1 = uVar9;
    uVar10 = param_1 >> 0x1f;
    uVar6 = uVar2;
    break;
  default:
    uVar2 = uVar1 * 0x20;
    if (uVar9 < uVar1) {
      iVar3 = iVar3 + -1;
      uVar1 = 0;
    }
    else {
      uVar1 = uVar9 << 0x1f;
      uVar9 = uVar9 >> 1;
    }
    uVar6 = uVar2 >> 0x10;
    uVar8 = uVar9 / uVar6;
    uVar10 = (uVar2 & 0xffe0) * uVar8;
    uVar1 = uVar1 >> 0x10 | uVar9 % uVar6 << 0x10;
    uVar9 = uVar8;
    if (uVar1 < uVar10) {
      uVar1 = uVar1 + uVar2;
      uVar9 = uVar8 - 1;
      if ((uVar2 <= uVar1) && (uVar1 < uVar10)) {
        uVar9 = uVar8 - 2;
        uVar1 = uVar1 + uVar2;
      }
    }
    uVar8 = (uVar1 - uVar10) / uVar6;
    uVar5 = (uVar2 & 0xffe0) * uVar8;
    uVar6 = ((uVar1 - uVar10) % uVar6) * 0x10000;
    uVar1 = uVar8;
    uVar10 = uVar6;
    if (uVar6 < uVar5) {
      uVar10 = uVar6 + uVar2;
      uVar1 = uVar8 - 1;
      if ((uVar6 <= uVar10) && (uVar10 < uVar5)) {
        uVar1 = uVar8 - 2;
        uVar10 = uVar10 + uVar2;
      }
    }
    uVar1 = uVar9 << 0x10 | uVar1 | (uint)(uVar10 != uVar5);
    uVar10 = uVar4;
    goto LAB_ram_8002407a;
  }
  if (uVar6 == 3) {
    uVar1 = 0x400000;
    iVar7 = 0xff;
    uVar10 = 0;
    goto LAB_ram_800240b4;
  }
  uVar4 = uVar10;
  if (uVar6 == 1) {
switchD_ram_80023f9c_caseD_2:
    uVar1 = 0;
    uVar10 = uVar4;
LAB_ram_80024158:
    iVar7 = 0;
  }
  else {
    if (uVar6 != 2) {
LAB_ram_8002407a:
      iVar7 = iVar3 + 0x7f;
      uVar4 = uVar10;
      if (iVar7 < 1) {
        if (0x1b < (int)(1U - iVar7)) goto switchD_ram_80023f9c_caseD_2;
        uVar9 = uVar1 >> (1U - iVar7 & 0x1f);
        uVar2 = (uint)(uVar1 << (iVar3 + 0x9eU & 0x1f) != 0);
        uVar6 = uVar9 | uVar2;
        if (((uVar9 & 7) != 0 || uVar2 != 0) && ((uVar9 & 0xf | uVar2) != 4)) {
          uVar6 = uVar6 + 4;
        }
        uVar1 = uVar6 >> 3;
        if ((int)(uVar6 << 5) < 0) {
          uVar1 = 0;
          iVar7 = 1;
          goto LAB_ram_800240b4;
        }
        goto LAB_ram_80024158;
      }
      if (((uVar1 & 7) != 0) && ((uVar1 & 0xf) != 4)) {
        uVar1 = uVar1 + 4;
      }
      if ((int)(uVar1 << 4) < 0) {
        uVar1 = uVar1 & 0xf7ffffff;
        iVar7 = iVar3 + 0x80;
      }
      if (iVar7 < 0xff) {
        uVar1 = uVar1 >> 3;
        goto LAB_ram_800240b4;
      }
    }
switchD_ram_80023f9c_caseD_1:
    uVar10 = uVar4;
    uVar1 = 0;
    iVar7 = 0xff;
  }
LAB_ram_800240b4:
  return uVar10 << 0x1f | iVar7 << 0x17 | uVar1 & 0x7fffff;
}



/* ram:8002415c FUN_ram_8002415c */

bool FUN_ram_8002415c(uint param_1,uint param_2)

{
  bool bVar1;
  uint uVar2;
  uint uVar3;
  uint uVar4;
  
  gp = 0x80b00;
  uVar3 = param_1 >> 0x17 & 0xff;
  uVar4 = param_1 & 0x7fffff;
  uVar2 = param_2 >> 0x17 & 0xff;
  if (uVar3 == 0xff) {
    if (uVar4 != 0) {
      gp = 0x80b00;
      return true;
    }
    if (uVar2 != 0xff) {
      gp = 0x80b00;
      return true;
    }
    if ((param_2 & 0x7fffff) != 0) {
      gp = 0x80b00;
      return true;
    }
  }
  else {
    if (uVar2 == 0xff) {
      gp = 0x80b00;
      return true;
    }
    if (uVar3 != uVar2) {
      gp = 0x80b00;
      return true;
    }
    if (uVar4 != (param_2 & 0x7fffff)) {
      gp = 0x80b00;
      return true;
    }
  }
  bVar1 = false;
  if ((param_1 >> 0x1f != param_2 >> 0x1f) && (bVar1 = true, uVar3 == 0)) {
    return uVar4 != 0;
  }
  return bVar1;
}



/* ram:800241b0 FUN_ram_800241b0 */

undefined4 FUN_ram_800241b0(uint param_1,uint param_2)

{
  uint uVar1;
  int iVar2;
  uint uVar3;
  uint uVar4;
  uint uVar5;
  
  gp = 0x80b00;
  uVar3 = param_1 & 0x7fffff;
  uVar4 = param_1 >> 0x17 & 0xff;
  uVar5 = param_2 & 0x7fffff;
  uVar1 = param_2 >> 0x17 & 0xff;
  iVar2 = -((int)param_2 >> 0x1f);
  if (((uVar4 == 0xff) && (uVar3 != 0)) || ((uVar1 == 0xff && (uVar5 != 0)))) {
    return 0xfffffffe;
  }
  if (uVar4 == 0) {
    if (uVar1 == 0) {
      if (uVar3 == 0) {
        if (uVar5 == 0) {
          gp = 0x80b00;
          return 0;
        }
        goto LAB_ram_800241ee;
      }
      goto LAB_ram_8002421c;
    }
    if (uVar3 == 0) goto LAB_ram_800241ee;
  }
  else if (uVar1 == 0) {
LAB_ram_8002421c:
    if (uVar5 == 0) goto LAB_ram_8002421e;
  }
  if (iVar2 != -((int)param_1 >> 0x1f)) {
LAB_ram_8002421e:
    if (-((int)param_1 >> 0x1f) != 0) {
      return 0xffffffff;
    }
    return 1;
  }
  if (uVar4 <= uVar1) {
    if (uVar1 <= uVar4) {
      if (uVar5 < uVar3) goto LAB_ram_80024214;
      if (uVar5 <= uVar3) {
        gp = 0x80b00;
        return 0;
      }
    }
LAB_ram_800241ee:
    if (iVar2 != 0) {
      gp = 0x80b00;
      return 1;
    }
    return 0xffffffff;
  }
LAB_ram_80024214:
  if (iVar2 == 0) {
    gp = 0x80b00;
    return 1;
  }
  gp = 0x80b00;
  return 0xffffffff;
}



/* ram:80024226 FUN_ram_80024226 */

undefined4 FUN_ram_80024226(uint param_1,uint param_2)

{
  uint uVar1;
  int iVar2;
  uint uVar3;
  uint uVar4;
  uint uVar5;
  
  gp = 0x80b00;
  uVar3 = param_1 & 0x7fffff;
  uVar4 = param_1 >> 0x17 & 0xff;
  uVar5 = param_2 & 0x7fffff;
  uVar1 = param_2 >> 0x17 & 0xff;
  iVar2 = -((int)param_2 >> 0x1f);
  if (((uVar4 == 0xff) && (uVar3 != 0)) || ((uVar1 == 0xff && (uVar5 != 0)))) {
    return 2;
  }
  if (uVar4 == 0) {
    if (uVar1 == 0) {
      if (uVar3 == 0) {
        if (uVar5 == 0) {
          gp = 0x80b00;
          return 0;
        }
        goto LAB_ram_80024264;
      }
      goto LAB_ram_80024292;
    }
    if (uVar3 == 0) goto LAB_ram_80024264;
  }
  else if (uVar1 == 0) {
LAB_ram_80024292:
    if (uVar5 == 0) goto LAB_ram_80024294;
  }
  if (iVar2 != -((int)param_1 >> 0x1f)) {
LAB_ram_80024294:
    if (-((int)param_1 >> 0x1f) != 0) {
      return 0xffffffff;
    }
    return 1;
  }
  if (uVar4 <= uVar1) {
    if (uVar1 <= uVar4) {
      if (uVar5 < uVar3) goto LAB_ram_8002428a;
      if (uVar5 <= uVar3) {
        gp = 0x80b00;
        return 0;
      }
    }
LAB_ram_80024264:
    if (iVar2 != 0) {
      gp = 0x80b00;
      return 1;
    }
    return 0xffffffff;
  }
LAB_ram_8002428a:
  if (iVar2 == 0) {
    gp = 0x80b00;
    return 1;
  }
  gp = 0x80b00;
  return 0xffffffff;
}



/* ram:8002429c FUN_ram_8002429c */

uint FUN_ram_8002429c(uint param_1,uint param_2)

{
  uint uVar1;
  uint uVar2;
  uint uVar3;
  int iVar4;
  int iVar5;
  uint uVar6;
  int iVar7;
  uint uVar8;
  uint uVar9;
  int iVar10;
  uint uVar11;
  
  gp = 0x80b00;
  uVar9 = param_1 >> 0x17 & 0xff;
  uVar3 = param_1 & 0x7fffff;
  uVar11 = param_1 >> 0x1f;
  if (uVar9 == 0) {
    if (uVar3 != 0) {
      iVar10 = FUN_ram_80024c3e(uVar3);
      uVar3 = uVar3 << (iVar10 - 5U & 0x1f);
      iVar10 = -0x76 - iVar10;
      goto LAB_ram_800242d8;
    }
    iVar10 = 0;
    uVar9 = 1;
  }
  else if (uVar9 == 0xff) {
    uVar9 = 2;
    iVar10 = 0xff;
    if (uVar3 != 0) {
      uVar9 = 3;
      iVar10 = 0xff;
    }
  }
  else {
    uVar3 = uVar3 << 3 | 0x4000000;
    iVar10 = uVar9 - 0x7f;
LAB_ram_800242d8:
    uVar9 = 0;
  }
  uVar6 = param_2 >> 0x17 & 0xff;
  uVar1 = param_2 & 0x7fffff;
  if (uVar6 == 0) {
    if (uVar1 != 0) {
      iVar7 = FUN_ram_80024c3e(uVar1);
      uVar1 = uVar1 << (iVar7 - 5U & 0x1f);
      iVar7 = -0x76 - iVar7;
      goto LAB_ram_80024302;
    }
    iVar7 = 0;
    uVar6 = 1;
  }
  else if (uVar6 == 0xff) {
    uVar6 = 2;
    iVar7 = 0xff;
    if (uVar1 != 0) {
      uVar6 = 3;
      iVar7 = 0xff;
    }
  }
  else {
    uVar1 = uVar1 << 3 | 0x4000000;
    iVar7 = uVar6 - 0x7f;
LAB_ram_80024302:
    uVar6 = 0;
  }
  uVar8 = uVar9 << 2 | uVar6;
  iVar5 = iVar10 + iVar7 + 1;
  uVar2 = uVar3;
  if (uVar8 < 0xb) {
    uVar11 = (param_1 ^ param_2) >> 0x1f;
    if (uVar8 < 3) {
      uVar2 = uVar1;
      uVar9 = uVar6;
      if (uVar8 - 1 < 2) goto LAB_ram_800243fe;
LAB_ram_80024328:
      uVar6 = (uVar1 & 0xffff) * (uVar3 & 0xffff);
      uVar9 = (uVar3 >> 0x10) * (uVar1 & 0xffff);
      iVar4 = (uVar3 >> 0x10) * (uVar1 >> 0x10);
      uVar3 = (uVar6 >> 0x10) + (uVar1 >> 0x10) * (uVar3 & 0xffff) + uVar9;
      if (uVar3 < uVar9) {
        iVar4 = iVar4 + 0x10000;
      }
      uVar9 = uVar3 * 0x10000 + (uVar6 & 0xffff);
      iVar4 = (uVar3 >> 0x10) + iVar4;
      uVar1 = uVar9 >> 0x1a;
      uVar3 = (uint)((uVar9 & 0x3ffffff) != 0);
      uVar2 = uVar3 | uVar1 | iVar4 * 0x40;
      iVar10 = iVar10 + iVar7;
      if (iVar4 * 0x400 < 0) {
        uVar2 = uVar3 | uVar1 & 1 | uVar2 >> 1;
        iVar10 = iVar5;
      }
LAB_ram_80024410:
      iVar7 = iVar10 + 0x7f;
      if (iVar7 < 1) {
        if ((int)(1U - iVar7) < 0x1c) {
          uVar9 = uVar2 >> (1U - iVar7 & 0x1f);
          uVar3 = (uint)(uVar2 << (iVar10 + 0x9eU & 0x1f) != 0);
          uVar1 = uVar9 | uVar3;
          if (((uVar9 & 7) != 0 || uVar3 != 0) && ((uVar9 & 0xf | uVar3) != 4)) {
            uVar1 = uVar1 + 4;
          }
          uVar2 = uVar1 >> 3;
          if ((int)(uVar1 << 5) < 0) {
            uVar2 = 0;
            iVar7 = 1;
            goto LAB_ram_8002444a;
          }
        }
        else {
LAB_ram_800244d0:
          uVar2 = 0;
        }
        iVar7 = 0;
        goto LAB_ram_8002444a;
      }
      if (((uVar2 & 7) != 0) && ((uVar2 & 0xf) != 4)) {
        uVar2 = uVar2 + 4;
      }
      if ((int)(uVar2 << 4) < 0) {
        uVar2 = uVar2 & 0xf7ffffff;
        iVar7 = iVar10 + 0x80;
      }
      if (iVar7 < 0xff) {
        uVar2 = uVar2 >> 3;
        goto LAB_ram_8002444a;
      }
    }
    else {
      uVar8 = 1 << (uVar9 << 2 | uVar6);
      if ((uVar8 & 0x530) == 0) {
        if ((uVar8 & 0x240) != 0) goto LAB_ram_800244c4;
        if ((uVar8 & 0x88) != 0) goto LAB_ram_800243fc;
        goto LAB_ram_80024328;
      }
LAB_ram_800243fe:
      if (uVar9 != 2) {
        if (uVar9 != 3) {
          iVar10 = iVar5;
          if (uVar9 != 1) goto LAB_ram_80024410;
          goto LAB_ram_800244d0;
        }
        goto LAB_ram_800244c4;
      }
    }
    uVar2 = 0;
    iVar7 = 0xff;
  }
  else {
    if (uVar8 != 0xf) {
      if (uVar8 == 0xb) {
LAB_ram_800243fc:
        uVar2 = uVar1;
        uVar9 = uVar6;
        uVar11 = param_2 >> 0x1f;
      }
      goto LAB_ram_800243fe;
    }
LAB_ram_800244c4:
    uVar2 = 0x400000;
    iVar7 = 0xff;
    uVar11 = 0;
  }
LAB_ram_8002444a:
  return iVar7 << 0x17 | uVar2 & 0x7fffff | uVar11 << 0x1f;
}



/* ram:800244d6 FUN_ram_800244d6 */

uint FUN_ram_800244d6(uint param_1,uint param_2)

{
  bool bVar1;
  uint uVar2;
  uint uVar3;
  uint uVar4;
  int iVar5;
  uint uVar6;
  uint uVar7;
  uint uVar8;
  uint uVar9;
  uint uVar10;
  uint uVar11;
  uint uVar12;
  
  gp = 0x80b00;
  uVar6 = param_1 & 0x7fffff;
  uVar3 = param_1 >> 0x1f;
  uVar4 = uVar6 * 8;
  uVar8 = param_2 & 0x7fffff;
  uVar12 = param_1 >> 0x17 & 0xff;
  uVar7 = param_2 >> 0x17 & 0xff;
  param_2 = param_2 >> 0x1f;
  uVar10 = uVar8 * 8;
  if ((uVar7 != 0xff) || (uVar8 == 0)) {
    param_2 = param_2 ^ 1;
  }
  uVar9 = uVar12 - uVar7;
  uVar2 = uVar3;
  uVar11 = uVar4;
  if (param_2 == uVar3) {
    if ((int)uVar9 < 1) {
      if (uVar9 == 0) {
        uVar7 = uVar12 + 1;
        if ((uVar7 & 0xfe) == 0) {
          if (uVar12 != 0) {
            if (uVar6 != 0) {
LAB_ram_80024624:
              uVar10 = uVar4;
              if (uVar8 != 0) goto LAB_ram_8002473a;
            }
            goto LAB_ram_800245ae;
          }
          uVar11 = uVar10;
          if (((uVar6 != 0) && (uVar11 = uVar4, uVar8 != 0)) &&
             (uVar11 = uVar10 + uVar4, (int)(uVar11 * 0x20) < 0)) {
            uVar11 = uVar11 & 0xfbffffff;
            uVar12 = 1;
          }
        }
        else {
          if (uVar7 == 0xff) {
            uVar12 = 0xff;
LAB_ram_8002479e:
            uVar10 = 0;
            goto LAB_ram_800247a0;
          }
          uVar11 = uVar10 + uVar4 >> 1;
          uVar12 = uVar7;
        }
      }
      else {
        uVar8 = uVar7 - uVar12;
        if (uVar12 == 0) {
          uVar11 = uVar10;
          uVar12 = uVar8;
          if (uVar6 == 0) goto LAB_ram_8002460c;
          if (uVar8 - 1 == 0) goto LAB_ram_8002452e;
          bVar1 = uVar8 != 0xff;
          uVar8 = uVar8 - 1;
          if (bVar1) goto LAB_ram_800245c4;
        }
        else if (uVar7 != 0xff) {
          uVar4 = uVar4 | 0x4000000;
LAB_ram_800245c4:
          uVar11 = 1;
          if ((int)uVar8 < 0x1c) {
            uVar11 = (uint)(uVar4 << (0x20 - uVar8 & 0x1f) != 0) | uVar4 >> (uVar8 & 0x1f);
          }
          uVar11 = uVar10 + uVar11;
          goto LAB_ram_80024570;
        }
LAB_ram_800245ae:
        uVar2 = uVar3;
        uVar11 = uVar10;
        uVar12 = 0xff;
      }
    }
    else if (uVar7 == 0) {
      if (uVar8 != 0) {
        uVar9 = uVar12 - 1;
        if (uVar9 == 0) {
LAB_ram_8002452e:
          uVar11 = uVar10 + uVar4;
          uVar7 = 1;
          goto LAB_ram_80024570;
        }
        if (uVar12 != 0xff) goto LAB_ram_8002454e;
      }
    }
    else if (uVar12 != 0xff) {
      uVar10 = uVar10 | 0x4000000;
LAB_ram_8002454e:
      uVar11 = 1;
      if ((int)uVar9 < 0x1c) {
        uVar11 = uVar10 >> (uVar9 & 0x1f) | (uint)(uVar10 << (0x20 - uVar9 & 0x1f) != 0);
      }
      uVar11 = uVar11 + uVar4;
      uVar7 = uVar12;
LAB_ram_80024570:
      uVar12 = uVar7;
      if ((int)(uVar11 << 5) < 0) {
        uVar12 = uVar7 + 1;
        if (uVar12 == 0xff) goto LAB_ram_8002479e;
        uVar11 = uVar11 >> 1 & 0x7dffffff | uVar11 & 1;
      }
    }
  }
  else if ((int)uVar9 < 1) {
    if (uVar9 == 0) {
      if ((uVar12 + 1 & 0xfe) == 0) {
        if (uVar12 != 0) {
          if (uVar6 != 0) goto LAB_ram_80024624;
          uVar3 = param_2;
          if (uVar8 != 0) goto LAB_ram_800245ae;
LAB_ram_8002473a:
          uVar3 = 0;
          uVar10 = 0x2000000;
          uVar12 = 0xff;
          goto LAB_ram_800247a0;
        }
        if (uVar6 == 0) {
          uVar2 = param_2;
          uVar11 = uVar10;
          if (uVar8 == 0) {
LAB_ram_80024710:
            uVar3 = 0;
            goto LAB_ram_800247a0;
          }
        }
        else if (uVar8 != 0) {
          uVar4 = uVar4 + uVar8 * -8;
          uVar2 = param_2;
          uVar11 = uVar10 + uVar6 * -8;
          if ((-1 < (int)(uVar4 * 0x20)) && (uVar2 = uVar3, uVar11 = uVar4, uVar4 == 0)) {
            uVar10 = 0;
            goto LAB_ram_80024710;
          }
        }
      }
      else {
        uVar11 = uVar4 + uVar8 * -8;
        if ((int)(uVar11 * 0x20) < 0) {
          uVar11 = uVar10 + uVar6 * -8;
          uVar3 = param_2;
        }
        else if (uVar11 == 0) {
          uVar10 = 0;
          uVar12 = 0;
          goto LAB_ram_80024710;
        }
LAB_ram_80024758:
        iVar5 = FUN_ram_80024c3e(uVar11);
        uVar10 = iVar5 - 5;
        uVar11 = uVar11 << (uVar10 & 0x1f);
        uVar2 = uVar3;
        if ((int)uVar10 < (int)uVar12) {
          uVar11 = uVar11 & 0xfbffffff;
          uVar12 = uVar12 - uVar10;
        }
        else {
          uVar10 = (uVar10 - uVar12) + 1;
          uVar11 = uVar11 >> (uVar10 & 0x1f) | (uint)(uVar11 << (0x20 - uVar10 & 0x1f) != 0);
          uVar12 = 0;
        }
      }
    }
    else {
      uVar3 = uVar7 - uVar12;
      if (uVar12 == 0) {
        uVar2 = param_2;
        uVar11 = uVar10;
        uVar12 = uVar3;
        if (uVar6 == 0) goto LAB_ram_8002460c;
        if (uVar3 - 1 == 0) {
          uVar11 = uVar10 + uVar6 * -8;
          goto LAB_ram_80024650;
        }
        bVar1 = uVar3 != 0xff;
        uVar3 = uVar3 - 1;
        if (bVar1) goto LAB_ram_800246d8;
      }
      else if (uVar7 != 0xff) {
        uVar4 = uVar4 | 0x4000000;
LAB_ram_800246d8:
        uVar11 = 1;
        if ((int)uVar3 < 0x1c) {
          uVar11 = uVar4 >> (uVar3 & 0x1f) | (uint)(uVar4 << (0x20 - uVar3 & 0x1f) != 0);
        }
        uVar11 = uVar10 - uVar11;
        goto LAB_ram_8002467e;
      }
      uVar2 = param_2;
      uVar11 = uVar10;
      uVar12 = 0xff;
    }
  }
  else {
    param_2 = uVar3;
    if (uVar7 == 0) {
      if (uVar8 != 0) {
        uVar9 = uVar12 - 1;
        if (uVar9 == 0) {
          uVar11 = uVar4 + uVar8 * -8;
LAB_ram_80024650:
          uVar7 = 1;
          goto LAB_ram_8002467e;
        }
        if (uVar12 != 0xff) goto LAB_ram_8002465c;
      }
    }
    else if (uVar12 != 0xff) {
      uVar10 = uVar10 | 0x4000000;
LAB_ram_8002465c:
      uVar11 = 1;
      if ((int)uVar9 < 0x1c) {
        uVar11 = uVar10 >> (uVar9 & 0x1f) | (uint)(uVar10 << (0x20 - uVar9 & 0x1f) != 0);
      }
      uVar11 = uVar4 - uVar11;
      uVar7 = uVar12;
LAB_ram_8002467e:
      uVar2 = param_2;
      uVar12 = uVar7;
      if ((int)(uVar11 << 5) < 0) {
        uVar11 = uVar11 & 0x3ffffff;
        uVar3 = param_2;
        goto LAB_ram_80024758;
      }
    }
  }
LAB_ram_8002460c:
  uVar3 = uVar2;
  uVar10 = uVar11;
  if (((uVar11 & 7) != 0) && ((uVar11 & 0xf) != 4)) {
    uVar10 = uVar11 + 4;
  }
LAB_ram_800247a0:
  if ((int)(uVar10 << 5) < 0) {
    uVar12 = uVar12 + 1;
    if (uVar12 == 0xff) {
      uVar10 = 0;
    }
    else {
      uVar10 = uVar10 & 0xfbffffff;
    }
  }
  uVar10 = uVar10 >> 3;
  if ((uVar12 == 0xff) && (uVar10 != 0)) {
    uVar10 = 0x400000;
    uVar3 = 0;
  }
  return uVar3 << 0x1f | uVar10 & 0x7fffff | (uVar12 & 0xff) << 0x17;
}



/* ram:800247f8 FUN_ram_800247f8 */

bool FUN_ram_800247f8(uint param_1,uint param_2)

{
  bool bVar1;
  
  gp = 0x80b00;
  if ((((param_1 >> 0x17 & 0xff) != 0xff) || (bVar1 = true, (param_1 & 0x7fffff) == 0)) &&
     (bVar1 = false, (param_2 >> 0x17 & 0xff) == 0xff)) {
    bVar1 = (param_2 & 0x7fffff) != 0;
  }
  return bVar1;
}



/* ram:8002482c FUN_ram_8002482c */

uint FUN_ram_8002482c(uint param_1)

{
  uint uVar1;
  uint uVar2;
  
  gp = 0x80b00;
  uVar2 = param_1 >> 0x17 & 0xff;
  if (uVar2 < 0x7f) {
    uVar1 = 0;
  }
  else {
    if (0x9d < uVar2) {
      return -((int)param_1 >> 0x1f) + 0x7fffffff;
    }
    uVar1 = param_1 & 0x7fffff | 0x800000;
    if (uVar2 < 0x96) {
      uVar1 = uVar1 >> (0x96 - uVar2 & 0x1f);
    }
    else {
      uVar1 = uVar1 << (uVar2 - 0x96 & 0x1f);
    }
    if (-((int)param_1 >> 0x1f) != 0) {
      return -uVar1;
    }
  }
  return uVar1;
}



/* ram:80024888 FUN_ram_80024888 */

uint FUN_ram_80024888(uint param_1)

{
  uint uVar1;
  uint uVar2;
  uint uVar3;
  
  gp = 0x80b00;
  uVar3 = param_1 >> 0x17 & 0xff;
  uVar2 = -((int)param_1 >> 0x1f);
  if (uVar3 < 0x7f) {
    uVar1 = 0;
  }
  else {
    uVar1 = uVar2 - 1;
    if (((int)uVar3 < (int)((uVar2 ^ 1) + 0x9e)) && (uVar1 = 0, uVar2 == 0)) {
      uVar2 = param_1 & 0x7fffff | 0x800000;
      if (0x95 < uVar3) {
        return uVar2 << (uVar3 - 0x96 & 0x1f);
      }
      return uVar2 >> (0x96 - uVar3 & 0x1f);
    }
  }
  return uVar1;
}



/* ram:800248e2 FUN_ram_800248e2 */

uint FUN_ram_800248e2(uint param_1)

{
  uint uVar1;
  int iVar2;
  uint uVar3;
  int iVar4;
  
  gp = 0x80b00;
  if (param_1 == 0) {
    param_1 = 0;
    uVar1 = 0;
    iVar4 = 0;
  }
  else {
    uVar1 = ((int)param_1 >> 0x1f ^ param_1) - ((int)param_1 >> 0x1f);
    param_1 = param_1 >> 0x1f;
    iVar2 = FUN_ram_80024c3e(uVar1);
    iVar4 = 0x9e - iVar2;
    if (iVar4 < 0x97) {
      if (iVar2 == 8) {
        iVar4 = 0x96;
      }
      else {
        uVar1 = uVar1 << (iVar2 - 8U & 0x1f);
      }
    }
    else {
      if (iVar4 < 0x9a) {
        uVar3 = uVar1 << (iVar2 - 5U & 0x1f);
      }
      else {
        uVar3 = uVar1 >> (5U - iVar2 & 0x1f) | (uint)(uVar1 << (iVar2 + 0x1bU & 0x1f) != 0);
      }
      uVar1 = uVar3 & 0xfbffffff;
      if (((uVar3 & 7) != 0) && ((uVar3 & 0xf) != 4)) {
        uVar1 = uVar1 + 4;
      }
      if ((int)(uVar1 << 5) < 0) {
        uVar1 = uVar1 & 0xfbffffff;
        iVar4 = 0x9f - iVar2;
      }
      uVar1 = uVar1 >> 3;
    }
  }
  return param_1 << 0x1f | iVar4 << 0x17 | uVar1 & 0x7fffff;
}



/* ram:80024998 FUN_ram_80024998 */

uint FUN_ram_80024998(uint param_1)

{
  int iVar1;
  int iVar2;
  uint uVar3;
  
  gp = 0x80b00;
  iVar2 = 0;
  if (param_1 != 0) {
    iVar1 = FUN_ram_80024c3e();
    iVar2 = 0x9e - iVar1;
    if (iVar2 < 0x97) {
      if (iVar1 == 8) {
        iVar2 = 0x96;
      }
      else {
        param_1 = param_1 << (iVar1 - 8U & 0x1f);
      }
    }
    else {
      if (iVar2 < 0x9a) {
        uVar3 = param_1 << (iVar1 - 5U & 0x1f);
      }
      else {
        uVar3 = (uint)(param_1 << (iVar1 + 0x1bU & 0x1f) != 0) | param_1 >> (5U - iVar1 & 0x1f);
      }
      param_1 = uVar3 & 0xfbffffff;
      if (((uVar3 & 7) != 0) && ((uVar3 & 0xf) != 4)) {
        param_1 = param_1 + 4;
      }
      if ((int)(param_1 << 5) < 0) {
        param_1 = param_1 & 0xfbffffff;
        iVar2 = 0x9f - iVar1;
      }
      param_1 = param_1 >> 3;
    }
  }
  return iVar2 << 0x17 | param_1 & 0x7fffff;
}



/* ram:80024a32 FUN_ram_80024a32 */

undefined8 FUN_ram_80024a32(uint param_1)

{
  uint uVar1;
  uint uVar2;
  int iVar3;
  uint uVar4;
  
  gp = 0x80b00;
  uVar2 = param_1 >> 0x17 & 0xff;
  uVar1 = param_1 & 0x7fffff;
  if ((uVar2 + 1 & 0xfe) == 0) {
    if (uVar2 == 0) {
      uVar4 = 0;
      iVar3 = 0;
      if (uVar1 != 0) {
        iVar3 = FUN_ram_80024c3e(uVar1);
        if (iVar3 < 0xb) {
          uVar4 = uVar1 >> (0xbU - iVar3 & 0x1f);
          uVar1 = uVar1 << (iVar3 + 0x15U & 0x1f);
        }
        else {
          uVar4 = uVar1 << (iVar3 - 0xbU & 0x1f);
          uVar1 = 0;
        }
        iVar3 = 0x389 - iVar3;
      }
    }
    else {
      uVar4 = 0;
      if (uVar1 != 0) {
        uVar4 = uVar1 >> 3;
        uVar1 = uVar1 << 0x1d;
        uVar4 = uVar4 | 0x80000;
      }
      iVar3 = 0x7ff;
    }
  }
  else {
    uVar4 = uVar1 >> 3;
    iVar3 = uVar2 + 0x380;
    uVar1 = uVar1 << 0x1d;
  }
  return CONCAT44(iVar3 << 0x14 | uVar4 & 0xfffff | param_1 & 0x80000000,uVar1);
}



/* ram:80024ac8 FUN_ram_80024ac8 */

uint FUN_ram_80024ac8(uint param_1,uint param_2)

{
  uint uVar1;
  uint uVar2;
  uint uVar3;
  uint uVar4;
  int iVar5;
  uint uVar6;
  
  gp = 0x80b00;
  uVar2 = param_2 >> 0x14 & 0x7ff;
  uVar3 = param_1 >> 0x1d | (param_2 << 0xc) >> 9;
  param_2 = param_2 >> 0x1f;
  uVar6 = param_1 << 3;
  if ((uVar2 + 1 & 0x7fe) == 0) {
    if (uVar2 == 0) {
      uVar2 = (uint)(uVar6 != 0 || uVar3 != 0);
LAB_ram_80024b2a:
      uVar1 = 0;
    }
    else {
      uVar4 = 0xff;
      uVar1 = 0xff;
      uVar2 = 0;
      if (uVar6 == 0 && uVar3 == 0) goto LAB_ram_80024b8a;
      uVar2 = uVar3 << 3;
      uVar6 = 0x2000000;
LAB_ram_80024b68:
      uVar2 = uVar6 | uVar2;
      uVar1 = uVar4;
    }
    if ((uVar2 & 7) == 0) goto LAB_ram_80024b8a;
  }
  else {
    uVar4 = uVar2 - 0x380;
    if (0xfe < (int)uVar4) {
      uVar2 = 0;
      uVar1 = 0xff;
      goto LAB_ram_80024b8a;
    }
    if (0 < (int)uVar4) {
      uVar6 = uVar6 >> 0x1d;
      uVar2 = uVar3 << 3 | (uint)((param_1 & 0x3ffffff) != 0);
      goto LAB_ram_80024b68;
    }
    if (-0x18 < (int)uVar4) {
      uVar3 = uVar3 | 0x800000;
      uVar1 = 0x1e - uVar4;
      if ((int)uVar1 < 0x20) {
        uVar2 = (uint)(uVar6 << (uVar2 - 0x37e & 0x1f) != 0) | uVar3 << (uVar2 - 0x37e & 0x1f) |
                uVar6 >> (uVar1 & 0x1f);
      }
      else {
        iVar5 = 0;
        if (uVar1 != 0x20) {
          iVar5 = uVar3 << (uVar2 - 0x35e & 0x1f);
        }
        uVar2 = uVar3 >> (-uVar4 - 2 & 0x1f) | (uint)(iVar5 != 0 || uVar6 != 0);
      }
      goto LAB_ram_80024b2a;
    }
    uVar2 = 1;
    uVar1 = 0;
  }
  if ((uVar2 & 0xf) != 4) {
    uVar2 = uVar2 + 4;
  }
LAB_ram_80024b8a:
  if ((int)(uVar2 << 5) < 0) {
    uVar1 = uVar1 + 1;
    if (uVar1 == 0xff) {
      uVar2 = 0;
    }
    else {
      uVar2 = uVar2 & 0xfbffffff;
    }
  }
  uVar2 = uVar2 >> 3;
  if ((uVar1 == 0xff) && (uVar2 != 0)) {
    uVar2 = 0x400000;
    param_2 = 0;
  }
  return param_2 << 0x1f | (uVar1 & 0xff) << 0x17 | uVar2;
}



/* ram:80024bde FUN_ram_80024bde */

void FUN_ram_80024bde(void)

{
  code *UNRECOVERED_JUMPTABLE;
  
  gp = 0x80b00;
                    /* WARNING: Could not recover jumptable at 0x80024c0c. Too many branches */
                    /* WARNING: Treating indirect jump as call */
  (*UNRECOVERED_JUMPTABLE)();
  return;
}



/* ram:80024be6 FUN_ram_80024be6 */

void FUN_ram_80024be6(void)

{
  code *UNRECOVERED_JUMPTABLE;
  
  gp = 0x80b00;
                    /* WARNING: Could not recover jumptable at 0x80024c0c. Too many branches */
                    /* WARNING: Treating indirect jump as call */
  (*UNRECOVERED_JUMPTABLE)();
  return;
}



/* ram:80024bf4 FUN_ram_80024bf4 */

void FUN_ram_80024bf4(void)

{
  code *UNRECOVERED_JUMPTABLE;
  
  gp = 0x80b00;
                    /* WARNING: Could not recover jumptable at 0x80024c0c. Too many branches */
                    /* WARNING: Treating indirect jump as call */
  (*UNRECOVERED_JUMPTABLE)();
  return;
}



/* ram:80024c0e FUN_ram_80024c0e */

void FUN_ram_80024c0e(void)

{
  code *UNRECOVERED_JUMPTABLE;
  
  gp = 0x80b00;
                    /* WARNING: Could not recover jumptable at 0x80024c18. Too many branches */
                    /* WARNING: Treating indirect jump as call */
  (*UNRECOVERED_JUMPTABLE)();
  return;
}



/* ram:80024c1a FUN_ram_80024c1a */

void FUN_ram_80024c1a(void)

{
  gp = 0x80b00;
  return;
}



/* ram:80024c3e FUN_ram_80024c3e */

int FUN_ram_80024c3e(uint param_1)

{
  int iVar1;
  
  gp = 0x80b00;
  if (param_1 < 0x10000) {
    iVar1 = (uint)(0xff < param_1) << 3;
  }
  else {
    iVar1 = 0x18;
    if (param_1 < 0x1000000) {
      iVar1 = 0x10;
    }
  }
  return (0x20 - iVar1) - (uint)(byte)(&DAT_ram_80038654)[param_1 >> iVar1];
}



/* ram:80024c7a FUN_ram_80024c7a */

void FUN_ram_80024c7a(undefined1 *param_1,undefined1 *param_2,int param_3)

{
  gp = 0x80b00;
  for (; param_3 != 0; param_3 = param_3 + -1) {
    *param_1 = *param_2;
    param_1 = param_1 + 1;
    param_2 = param_2 + 1;
  }
  return;
}



/* ram:80024cb6 FUN_ram_80024cb6 */

void FUN_ram_80024cb6(undefined1 *param_1,undefined1 param_2,int param_3)

{
  gp = 0x80b00;
  for (; param_3 != 0; param_3 = param_3 + -1) {
    *param_1 = param_2;
    param_1 = param_1 + 1;
  }
  return;
}



/* ram:80024cc6 FUN_ram_80024cc6 */

void FUN_ram_80024cc6(void)

{
  gp = 0x80b00;
  return;
}



/* ram:80024d48 FUN_ram_80024d48 */

void FUN_ram_80024d48(int param_1)

{
  gp = 0x80b00;
  if (*(char *)(param_1 + 9) == '\x01') {
    if ((DAT_ram_0008d280 & 0x80) == 0) {
      DAT_ram_0008d280 = DAT_ram_0008d280 | 0x80;
    }
    else {
      DAT_ram_0008d280 = DAT_ram_0008d280 & 0xffffff7f;
    }
  }
  return;
}



/* ram:80024fcc FUN_ram_80024fcc */

undefined4 FUN_ram_80024fcc(void)

{
  ushort *puVar1;
  uint uVar2;
  undefined4 uVar3;
  ushort uVar4;
  
  gp = 0x80b00;
  puVar1 = (ushort *)FUN_ram_80024c0e();
  uVar2 = FUN_ram_8003398c();
  uVar4 = (ushort)(*(char *)((int)puVar1 + 9) != '\0');
  if (*(char *)((int)puVar1 + 9) == '\x01') {
    *(uint *)(puVar1 + 0x1a) = uVar2 + 3000;
    uVar4 = 1;
  }
  uVar3 = 0;
  *puVar1 = *puVar1 & 0xfffd | uVar4 << 1;
  if ((*(uint *)(puVar1 + 0x1a) != 0) && (*(uint *)(puVar1 + 0x1a) <= uVar2)) {
    puVar1[0x1a] = 0;
    puVar1[0x1b] = 0;
    uVar3 = 1;
    *puVar1 = *puVar1 & 0xfffd;
  }
  return uVar3;
}



/* ram:8002501e FUN_ram_8002501e */

void FUN_ram_8002501e(void)

{
  int iVar1;
  
  gp = 0x80b00;
  FUN_ram_80024c0e();
  iVar1 = FUN_ram_80024fcc();
  if (iVar1 != 0) {
    FUN_ram_8002c170(0);
    DAT_ram_0008d278 = DAT_ram_0008d278 | 1;
    FUN_ram_8002e664();
  }
  return;
}



/* ram:80025370 FUN_ram_80025370 */

void FUN_ram_80025370(void)

{
  uint uVar1;
  ushort *puVar2;
  int iVar3;
  undefined8 uVar4;
  
  gp = 0x80b00;
  uVar4 = FUN_ram_80024c0e();
  uVar1 = (uint)uVar4;
  if ((DAT_ram_0008d280 & 4) == 0) {
    if ((DAT_ram_0008d280 & 0x80) == 0) {
      puVar2 = &DAT_ram_8003876c;
      iVar3 = 0;
      do {
        if (*puVar2 == uVar1) {
          (*(code *)(&PTR_FUN_ram_8002501e_ram_80038770)[iVar3 * 2])
                    ((int)((ulonglong)uVar4 >> 0x20));
          gp = 0x80b00;
          return;
        }
        iVar3 = iVar3 + 1;
        puVar2 = puVar2 + 4;
      } while (iVar3 != 0x54);
    }
    else if (uVar1 == 0xf20e) {
      FUN_ram_80024d48();
    }
  }
  else if (uVar1 == 0xf203) {
    FUN_ram_80024cc6();
  }
  return;
}



/* ram:800253dc FUN_ram_800253dc */

void FUN_ram_800253dc(uint param_1)

{
  gp = 0x80b00;
  DAT_ram_000807ff = 4;
  if (param_1 == 0x4600) {
    DAT_ram_00080800._1_1_ = 0xff;
  }
  else if (param_1 < 0x4601) {
    if (param_1 == 0x4300) {
      DAT_ram_00080800._0_1_ = (byte)DAT_ram_00080800 | 4;
    }
    else if (param_1 < 0x4301) {
      if (param_1 == 0x4100) {
        DAT_ram_00080800._0_1_ = (byte)DAT_ram_00080800 | 1;
      }
      else if (param_1 == 0x4200) {
        DAT_ram_00080800._0_1_ = (byte)DAT_ram_00080800 | 2;
      }
    }
    else if (param_1 == 0x4400) {
      DAT_ram_00080800._0_1_ = (byte)DAT_ram_00080800 | 0x10;
    }
    else if (param_1 == 0x4500) {
      DAT_ram_00080800._0_1_ = (byte)DAT_ram_00080800 | 8;
    }
  }
  else if (param_1 == 0x4900) {
    DAT_ram_00080800._2_1_ = DAT_ram_00080800._2_1_ | 1;
  }
  else if (param_1 < 0x4901) {
    if (param_1 == 0x4700) {
      DAT_ram_00080800._1_1_ = DAT_ram_00080800._1_1_ | 1;
    }
    else if (param_1 == 0x4800) {
      DAT_ram_00080800._2_1_ = 0xff;
    }
  }
  else if (param_1 == 0x4a01) {
    DAT_ram_00080800._3_1_ = DAT_ram_00080800._3_1_ | 1;
  }
  else if (param_1 == 0x4b01) {
    DAT_ram_00080800._3_1_ = 0xff;
  }
  DAT_ram_000807e0 = DAT_ram_000807e0 | 0x10;
  return;
}



/* ram:800254de FUN_ram_800254de */

void FUN_ram_800254de(uint param_1)

{
  gp = 0x80b00;
  DAT_ram_000807ff = 4;
  DAT_ram_00080800 = 0;
  if (((param_1 & 0xfffffcff) == 0x4000) || ((param_1 & 0xfffffeff) == 0x4400)) {
    DAT_ram_000807e0 = DAT_ram_000807e0 | 0x10;
  }
  return;
}



/* ram:80025562 FUN_ram_80025562 */

void FUN_ram_80025562(void)

{
  byte bVar1;
  uint uVar2;
  
  gp = 0x80b00;
  uVar2 = FUN_ram_80024c0e();
  FUN_ram_80024cb6(&DAT_ram_000807e1,0,8);
  bVar1 = DAT_ram_000807e0;
  uVar2 = uVar2 & 1;
  FUN_ram_80024cb6(&DAT_ram_000807ea,0,0xf);
  DAT_ram_000807fa = 0;
  DAT_ram_000807fd = 0;
  DAT_ram_000807fe = 0;
  DAT_ram_000807e0 =
       bVar1 & 0xe0 | (byte)uVar2 | (byte)(uVar2 << 1) | (byte)(uVar2 << 2) | (byte)(uVar2 << 3) |
       (byte)(uVar2 << 4);
  DAT_ram_00080800 = 0;
  return;
}



/* ram:800255c4 FUN_ram_800255c4 */

void FUN_ram_800255c4(int param_1)

{
  byte *pbVar1;
  int *piVar2;
  uint extraout_a2;
  uint extraout_a3;
  int iVar3;
  int iVar4;
  undefined8 uVar5;
  
  gp = 0x80b00;
  if (param_1 == 0) {
    return;
  }
  uVar5 = FUN_ram_80024c0e();
  piVar2 = (int *)((ulonglong)uVar5 >> 0x20);
  if ((piVar2 != (int *)0x0) && (iVar3 = *piVar2, iVar3 != 0)) {
    iVar4 = 0;
    do {
      pbVar1 = (byte *)((int)uVar5 + iVar4 * 2);
      if ((*pbVar1 == extraout_a2) && (pbVar1[1] == extraout_a3)) {
        if (iVar3 + -1 != iVar4) {
          FUN_ram_80024c7a(pbVar1,iVar4 * 2 + 2 + (int)uVar5,((iVar3 + -1) - iVar4) * 2);
        }
        *piVar2 = *piVar2 + -1;
        gp = 0x80b00;
        return;
      }
      iVar4 = iVar4 + 1;
    } while (iVar3 != iVar4);
  }
  return;
}



/* ram:800256bc FUN_ram_800256bc */

void FUN_ram_800256bc(uint param_1,uint param_2)

{
  int iVar1;
  
  gp = 0x80b00;
  if (((0x6f < (param_1 - 4 & 0xffff)) && (0x11 < (param_1 - 0x87 & 0xffff))) &&
     (7 < (param_1 - 0xe0 & 0xffff))) {
    return;
  }
  iVar1 = 0;
  while( true ) {
    if (DAT_ram_0008d1ac == iVar1) {
      if (DAT_ram_0008d1ac != 0x80) {
        iVar1 = DAT_ram_0008d1ac * 2;
        (&DAT_ram_000805e0)[iVar1] = (char)param_1;
        DAT_ram_0008d1ac = DAT_ram_0008d1ac + 1;
        (&DAT_ram_000805e1)[iVar1] = (char)param_2;
        DAT_ram_0008d1a7 = 1;
      }
      return;
    }
    if (((byte)(&DAT_ram_000805e0)[iVar1 * 2] == param_1) &&
       ((byte)(&DAT_ram_000805e1)[iVar1 * 2] == param_2)) break;
    iVar1 = iVar1 + 1;
  }
  gp = 0x80b00;
  return;
}



/* ram:80025746 FUN_ram_80025746 */

void FUN_ram_80025746(uint param_1)

{
  uint uVar1;
  undefined4 uVar2;
  undefined4 uVar3;
  undefined1 extraout_a4;
  uint uVar4;
  uint uVar5;
  ulonglong uVar6;
  
  gp = 0x80b00;
  if (param_1 < 4) {
    return;
  }
  uVar6 = FUN_ram_80024be6();
  uVar3 = (undefined4)(uVar6 >> 0x20);
  uVar1 = (uint)uVar6;
  uVar4 = uVar1 & 0xfffff000;
  if (uVar4 == 0x2000) {
    DAT_ram_000807fc = 2;
    DAT_ram_000807fd = (undefined1)(uVar1 & 0xfff);
    DAT_ram_000807fe = (undefined1)((uVar1 & 0xfff) >> 8);
    DAT_ram_000807e0 = DAT_ram_000807e0 | 8;
  }
  else if (uVar4 < 0x2001) {
    if ((uVar6 & 0xfffff000) != 0) {
      uVar4 = 0;
      do {
        uVar5 = 1 << (uVar4 & 0x1f) & (int)uVar1 >> 8 & 0xfU;
        if (uVar5 == 4) {
          uVar2 = 0xe2;
LAB_ram_800257bc:
          FUN_ram_800256bc(uVar2,uVar3);
        }
        else {
          if (uVar5 < 5) {
            if (uVar5 == 1) {
              uVar2 = 0xe0;
            }
            else {
              uVar2 = 0xe1;
              if (uVar5 != 2) goto LAB_ram_800257aa;
            }
            goto LAB_ram_800257bc;
          }
          uVar2 = 0xe3;
          if (uVar5 == 8) goto LAB_ram_800257bc;
        }
LAB_ram_800257aa:
        uVar4 = uVar4 + 1;
      } while (uVar4 != 8);
    }
    FUN_ram_800256bc(uVar1 & 0xff,uVar3);
  }
  else if (uVar4 == 0x3000) {
    DAT_ram_000807fa = (ushort)((uVar1 << 0x14) >> 0x14);
    DAT_ram_000807e0 = DAT_ram_000807e0 | 4;
    DAT_ram_000807f9 = extraout_a4;
  }
  else if (uVar4 == 0x4000) {
    FUN_ram_800253dc();
  }
  return;
}



/* ram:80025818 FUN_ram_80025818 */

void FUN_ram_80025818(void)

{
  int iVar1;
  undefined8 uVar2;
  
  gp = 0x80b00;
  uVar2 = FUN_ram_80024c0e();
  iVar1 = DAT_ram_0008d1ac;
  FUN_ram_800255c4(&DAT_ram_000805e0,&DAT_ram_0008d1ac,(int)uVar2,(int)((ulonglong)uVar2 >> 0x20));
  if (DAT_ram_0008d1ac != iVar1) {
    DAT_ram_0008d1a7 = 1;
  }
  return;
}



/* ram:80025848 FUN_ram_80025848 */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void FUN_ram_80025848(uint param_1)

{
  undefined4 uVar1;
  undefined4 uVar2;
  uint extraout_a4;
  uint extraout_a5;
  uint uVar3;
  uint uVar4;
  undefined8 uVar5;
  
  gp = 0x80b00;
  if ((param_1 & 0xfffff000) == 0x2000) {
    _DAT_ram_000807fc = 2;
    DAT_ram_000807fe = 0;
    DAT_ram_000807e0 = DAT_ram_000807e0 | 8;
    return;
  }
  uVar5 = FUN_ram_80024be6();
  uVar2 = (undefined4)((ulonglong)uVar5 >> 0x20);
  if (extraout_a4 < extraout_a5) {
    if (extraout_a5 == 0x3000) {
      DAT_ram_000807f9 = 3;
      DAT_ram_000807fa = 0;
      DAT_ram_000807e0 = DAT_ram_000807e0 | 4;
    }
    else if (extraout_a5 == 0x4000) {
      FUN_ram_800254de();
    }
  }
  else {
    if (extraout_a5 != 0) {
      uVar4 = 0;
      do {
        uVar3 = 1 << (uVar4 & 0x1f) & (int)(uint)uVar5 >> 8 & 0xfU;
        if (uVar3 == 4) {
          uVar1 = 0xe2;
LAB_ram_800258b8:
          FUN_ram_80025818(uVar1,uVar2);
        }
        else {
          if (uVar3 < 5) {
            if (uVar3 == 1) {
              uVar1 = 0xe0;
            }
            else {
              uVar1 = 0xe1;
              if (uVar3 != 2) goto LAB_ram_800258a6;
            }
            goto LAB_ram_800258b8;
          }
          uVar1 = 0xe3;
          if (uVar3 == 8) goto LAB_ram_800258b8;
        }
LAB_ram_800258a6:
        uVar4 = uVar4 + 1;
      } while (uVar4 != 8);
    }
    FUN_ram_80025818((uint)uVar5 & 0xff,uVar2);
  }
  return;
}



/* ram:80025906 FUN_ram_80025906 */

void FUN_ram_80025906(void)

{
  gp = 0x80b00;
  FUN_ram_80024c0e();
  FUN_ram_80024cb6(&DAT_ram_000805e0,0,0x100);
  FUN_ram_80024cb6(&DAT_ram_000806e0,0,0x100);
  DAT_ram_0008d1ac = 0;
  DAT_ram_0008d1a8 = 0;
  return;
}



/* ram:80025b2c FUN_ram_80025b2c */

void FUN_ram_80025b2c(void)

{
  byte *pbVar1;
  ushort *puVar2;
  int iVar3;
  undefined4 extraout_a2;
  uint uVar4;
  undefined2 *puVar5;
  byte *pbVar6;
  byte bVar7;
  undefined2 *puVar8;
  undefined8 uVar9;
  
  gp = 0x80b00;
  uVar9 = FUN_ram_80024bf4();
  iVar3 = (int)((ulonglong)uVar9 >> 0x20);
  puVar2 = (ushort *)uVar9;
  uVar4 = *(byte *)((int)puVar2 + 9) - 1 & 0xff;
  if (uVar4 < 0xb) {
    bVar7 = (&LAB_ram_80038a58)[uVar4];
  }
  else {
    bVar7 = 0;
    *puVar2 = *puVar2 & 0xff7f;
  }
  pbVar1 = (byte *)(iVar3 + 0x26);
  puVar5 = (undefined2 *)(iVar3 + 0x1e);
  pbVar6 = pbVar1;
  puVar8 = puVar5;
  do {
    if ((bVar7 & *pbVar6) == 0) {
      FUN_ram_80025848(*puVar8,extraout_a2);
    }
    pbVar6 = pbVar6 + 1;
    puVar8 = puVar8 + 1;
  } while (pbVar6 != (byte *)(iVar3 + 0x2a));
  do {
    if ((bVar7 & *pbVar1) != 0) {
      FUN_ram_80025746(*puVar5,extraout_a2);
    }
    pbVar1 = pbVar1 + 1;
    puVar5 = puVar5 + 1;
  } while (pbVar1 != (byte *)(iVar3 + 0x2a));
  return;
}



/* ram:80025ba8 FUN_ram_80025ba8 */

void FUN_ram_80025ba8(int param_1,int param_2,undefined4 param_3)

{
  int extraout_a5;
  
  gp = 0x80b00;
  if ((byte)(*(char *)(param_1 + 9) - 1U) < 0xb) {
    FUN_ram_80024c0e(*(undefined2 *)(param_2 + 0x22),param_3,*(undefined2 *)(param_2 + 0x20),
                     *(undefined2 *)(param_2 + 0x1e));
                    /* WARNING: Could not recover jumptable at 0x80025bdc. Too many branches */
                    /* WARNING: Treating indirect jump as call */
    (*(code *)(&PTR_LAB_ram_80025bde_ram_80038a0c)[extraout_a5])();
    return;
  }
  return;
}



/* ram:80025bf6 FUN_ram_80025bf6 */

void FUN_ram_80025bf6(void)

{
  undefined2 uVar1;
  undefined2 uVar2;
  ushort uVar3;
  ushort *puVar4;
  uint uVar5;
  int iVar6;
  undefined4 extraout_a2;
  undefined8 uVar7;
  
  gp = 0x80b00;
  uVar7 = FUN_ram_80024bf4();
  iVar6 = (int)((ulonglong)uVar7 >> 0x20);
  puVar4 = (ushort *)uVar7;
  uVar1 = *(undefined2 *)(iVar6 + 0x1e);
  uVar2 = *(undefined2 *)(iVar6 + 0x20);
  uVar3 = *(ushort *)(iVar6 + 0x22);
  uVar5 = FUN_ram_8003398c();
  *puVar4 = *puVar4 | 0x80;
  DAT_ram_0008d280 = DAT_ram_0008d280 | 1;
  if (*(char *)((int)puVar4 + 9) == '\x01') {
    *(uint *)(puVar4 + 0x1c) = uVar3 + uVar5;
  }
  if (((*(uint *)(puVar4 + 0x1c) != 0) && (*(uint *)(puVar4 + 0x1c) <= uVar5)) &&
     ((char)puVar4[0x1e] == '\0')) {
    FUN_ram_80025746(uVar2,extraout_a2);
    *(undefined1 *)(puVar4 + 0x1e) = 1;
    puVar4[0x1c] = 0;
    puVar4[0x1d] = 0;
  }
  if (*(char *)((int)puVar4 + 9) == '\v') {
    if ((char)puVar4[0x1e] == '\x01') {
      FUN_ram_80025848(uVar2,extraout_a2);
      *(undefined1 *)(puVar4 + 0x1e) = 0;
      goto LAB_ram_80025c7a;
    }
    if (*(uint *)(puVar4 + 0x1c) <= uVar5) goto LAB_ram_80025cba;
    FUN_ram_80025746(uVar1,extraout_a2);
    *(undefined1 *)(puVar4 + 0x1e) = 2;
    *(uint *)(puVar4 + 0x1c) = uVar5 + 10;
  }
  else {
LAB_ram_80025cba:
    if ((char)puVar4[0x1e] != '\x02') {
      gp = 0x80b00;
      return;
    }
  }
  if (*(uint *)(puVar4 + 0x1c) == 0) {
    gp = 0x80b00;
    return;
  }
  if (uVar5 < *(uint *)(puVar4 + 0x1c)) {
    gp = 0x80b00;
    return;
  }
  FUN_ram_80025848(uVar1,extraout_a2);
  *(undefined1 *)(puVar4 + 0x1e) = 0;
  puVar4[0x1c] = 0;
  puVar4[0x1d] = 0;
LAB_ram_80025c7a:
  *puVar4 = *puVar4 & 0xff7f;
  return;
}



/* ram:80025cc4 FUN_ram_80025cc4 */

void FUN_ram_80025cc4(void)

{
  undefined2 uVar1;
  int iVar2;
  uint uVar3;
  undefined4 extraout_a2;
  undefined8 uVar4;
  
  gp = 0x80b00;
  uVar4 = FUN_ram_80024bf4();
  iVar2 = (int)uVar4;
  uVar1 = *(undefined2 *)((int)((ulonglong)uVar4 >> 0x20) + 0x1e);
  uVar3 = FUN_ram_8003398c();
  if (*(char *)(iVar2 + 9) == '\x01') {
    if (*(char *)(iVar2 + 0x3c) == '\0') {
      FUN_ram_80025746(uVar1,extraout_a2);
      *(uint *)(iVar2 + 0x38) = uVar3 + 0xffff;
    }
    if (*(char *)(iVar2 + 0x3c) == '\x01') {
      FUN_ram_80025848(uVar1,extraout_a2);
      *(undefined1 *)(iVar2 + 0x3c) = 2;
    }
  }
  if (*(char *)(iVar2 + 9) != '\v') {
    gp = 0x80b00;
    return;
  }
  if ((*(uint *)(iVar2 + 0x38) == 0) || (uVar3 < *(uint *)(iVar2 + 0x38))) {
    if (*(char *)(iVar2 + 0x3c) == '\0') {
      *(undefined1 *)(iVar2 + 0x3c) = 1;
      gp = 0x80b00;
      return;
    }
    if (*(char *)(iVar2 + 0x3c) != '\x02') {
      gp = 0x80b00;
      return;
    }
  }
  else {
    *(undefined4 *)(iVar2 + 0x38) = 0;
    FUN_ram_80025848(uVar1,extraout_a2);
  }
  *(undefined1 *)(iVar2 + 0x3c) = 0;
  return;
}



/* ram:80025d4a FUN_ram_80025d4a */

void FUN_ram_80025d4a(void)

{
  char cVar1;
  ushort uVar2;
  ushort uVar3;
  ushort uVar4;
  ushort *puVar5;
  uint uVar6;
  int iVar7;
  undefined4 extraout_a2;
  undefined1 uVar8;
  undefined8 uVar9;
  
  gp = 0x80b00;
  uVar9 = FUN_ram_80024bf4();
  iVar7 = (int)((ulonglong)uVar9 >> 0x20);
  puVar5 = (ushort *)uVar9;
  uVar2 = *(ushort *)(iVar7 + 0x1e);
  uVar3 = *(ushort *)(iVar7 + 0x20);
  uVar4 = *(ushort *)(iVar7 + 0x22);
  *puVar5 = *puVar5 | 0x80;
  DAT_ram_0008d280 = DAT_ram_0008d280 | 1;
  uVar6 = FUN_ram_8003398c();
  if ((byte)(*(char *)((int)puVar5 + 9) - 1U) < 10) {
    FUN_ram_800256bc(uVar2,extraout_a2);
  }
  else if (*(char *)((int)puVar5 + 9) == '\v') {
    *(uint *)(puVar5 + 0x1c) = uVar4 + uVar6;
    *(undefined1 *)(puVar5 + 0x1e) = 1;
    FUN_ram_80025818(uVar2 & 0xff,extraout_a2);
  }
  cVar1 = (char)puVar5[0x1e];
  if (cVar1 == '\x01') {
    if (uVar6 < *(uint *)(puVar5 + 0x1c)) {
      gp = 0x80b00;
      return;
    }
    FUN_ram_800256bc(uVar3,extraout_a2);
    *(uint *)(puVar5 + 0x1c) = uVar6 + 0xb;
    uVar8 = 2;
  }
  else {
    if (cVar1 != '\x02') {
      if (cVar1 != '\x03') {
        gp = 0x80b00;
        return;
      }
      FUN_ram_80025818(uVar3 & 0xff,extraout_a2);
      *(undefined1 *)(puVar5 + 0x1e) = 0;
      *puVar5 = *puVar5 & 0xff7f;
      gp = 0x80b00;
      return;
    }
    if (uVar6 < *(uint *)(puVar5 + 0x1c)) {
      gp = 0x80b00;
      return;
    }
    uVar8 = 3;
  }
  *(undefined1 *)(puVar5 + 0x1e) = uVar8;
  return;
}



/* ram:80025e10 FUN_ram_80025e10 */

void FUN_ram_80025e10(void)

{
  byte bVar1;
  undefined2 uVar2;
  uint uVar3;
  undefined2 uVar4;
  ushort *puVar5;
  int iVar6;
  uint extraout_a2;
  char cVar7;
  char cVar8;
  uint uVar9;
  undefined8 uVar10;
  
  gp = 0x80b00;
  uVar10 = FUN_ram_80024bf4();
  iVar6 = (int)((ulonglong)uVar10 >> 0x20);
  puVar5 = (ushort *)uVar10;
  uVar3 = (uint)*(byte *)(iVar6 + 0x1e);
  uVar9 = (uint)*(byte *)(iVar6 + 0x1f);
  uVar4 = *(undefined2 *)(iVar6 + 0x20);
  uVar2 = *(undefined2 *)(iVar6 + 0x22);
  bVar1 = *(byte *)(iVar6 + 0x26);
  *puVar5 = *puVar5 | 0x80;
  DAT_ram_0008d280 = DAT_ram_0008d280 | 1;
  if (bVar1 == 2) {
    cVar7 = *(char *)((int)puVar5 + 9);
    if (cVar7 == '\x01') {
LAB_ram_80025ed8:
      if ((&DAT_ram_00082b75)[uVar9 * 0x48 + uVar3 * 0x5e8] != '\0') {
        gp = 0x80b00;
        return;
      }
      goto LAB_ram_80025efa;
    }
    if (cVar7 != '\x02') goto LAB_ram_80025eb6;
LAB_ram_80025e88:
    cVar8 = (&DAT_ram_00082b75)[uVar9 * 0x48 + uVar3 * 0x5e8];
    cVar7 = '\v';
  }
  else {
    if (bVar1 < 3) {
      cVar7 = *(char *)((int)puVar5 + 9);
      if (bVar1 == 0) {
        if (cVar7 != '\x01') {
          if (cVar7 == '\x02') goto LAB_ram_80025e88;
LAB_ram_80025eb6:
          cVar8 = '\v';
LAB_ram_80025eb8:
          if (cVar8 != cVar7) {
            gp = 0x80b00;
            return;
          }
          FUN_ram_80025848(uVar4,extraout_a2);
          *puVar5 = *puVar5 & 0xff7f;
          gp = 0x80b00;
          return;
        }
      }
      else if (cVar7 != '\x01') goto LAB_ram_80025eb6;
      FUN_ram_80025746();
      uVar3 = (uVar3 + 1) * (uVar9 + 1) & 0xff;
      uVar4 = uVar2;
LAB_ram_80025e74:
      FUN_ram_80025848(uVar4,uVar3);
      return;
    }
    if (bVar1 != 3) {
      gp = 0x80b00;
      return;
    }
    cVar8 = *(char *)((int)puVar5 + 9);
    if (cVar8 == '\x01') goto LAB_ram_80025ed8;
    if (cVar8 != '\x02') {
      cVar7 = '\v';
      goto LAB_ram_80025eb8;
    }
    cVar7 = (&DAT_ram_00082b75)[uVar9 * 0x48 + uVar3 * 0x5e8];
    uVar3 = extraout_a2;
    if (cVar7 == '\x01') goto LAB_ram_80025e74;
    cVar8 = '\v';
  }
  if (cVar7 != cVar8) {
    gp = 0x80b00;
    return;
  }
LAB_ram_80025efa:
  FUN_ram_80025746();
  gp = 0x80b00;
  return;
}



/* ram:80025f40 FUN_ram_80025f40 */

void FUN_ram_80025f40(void)

{
  undefined2 uVar1;
  undefined2 uVar2;
  uint uVar3;
  ushort *puVar4;
  int iVar5;
  undefined4 extraout_a2;
  uint uVar6;
  undefined8 uVar7;
  
  gp = 0x80b00;
  uVar7 = FUN_ram_80024bf4();
  iVar5 = (int)((ulonglong)uVar7 >> 0x20);
  puVar4 = (ushort *)uVar7;
  uVar3 = (uint)*(byte *)(iVar5 + 0x1e);
  uVar6 = (uint)*(byte *)(iVar5 + 0x1f);
  uVar1 = *(undefined2 *)(iVar5 + 0x20);
  uVar2 = *(undefined2 *)(iVar5 + 0x22);
  *puVar4 = *puVar4 | 0x80;
  DAT_ram_0008d280 = DAT_ram_0008d280 | 1;
  if (*(char *)((int)puVar4 + 9) == '\x02') {
    if (*(ushort *)(&DAT_ram_00082b86 + uVar6 * 0x48 + uVar3 * 0x5e8) < puVar4[0xd]) {
      if ((char)puVar4[0x1e] == '\0') {
        FUN_ram_80025848(uVar2,(uVar3 + 1) * (uVar6 + 1) & 0xff);
        FUN_ram_80025746(uVar1,extraout_a2);
        *(undefined1 *)(puVar4 + 0x1e) = 1;
      }
    }
    else if ((char)puVar4[0x1e] == '\x01') {
      FUN_ram_80025848(uVar1,extraout_a2);
      *(undefined1 *)(puVar4 + 0x1e) = 0;
    }
    if ((int)((ushort)(&DAT_ram_00086582)[uVar3 * 0x69 + uVar6 * 5] - 10) <=
        (int)(uint)*(ushort *)(&DAT_ram_00082b86 + uVar6 * 0x48 + uVar3 * 0x5e8)) {
      FUN_ram_80025746(uVar2,(uVar3 + 1) * (uVar6 + 1) & 0xff);
    }
  }
  else if ((puVar4[0xd] == 0) && (*(char *)((int)puVar4 + 9) == '\0')) {
    FUN_ram_80025848(uVar1,extraout_a2);
    *(undefined1 *)(puVar4 + 0x1e) = 0;
    *puVar4 = *puVar4 & 0xff7f;
  }
  return;
}



/* ram:8002605a FUN_ram_8002605a */

void FUN_ram_8002605a(void)

{
  undefined2 *puVar1;
  undefined2 *puVar2;
  int iVar3;
  int iVar4;
  int iVar5;
  
  gp = 0x80b00;
  puVar1 = &DAT_ram_00082b6c;
  iVar5 = 0;
  do {
    puVar2 = puVar1;
    iVar3 = 0;
    do {
      *(undefined4 *)(puVar2 + 0x1a) = 0;
      puVar2 = puVar2 + 0x24;
      iVar4 = iVar3 + 1;
      (&DAT_ram_00082b6c)[iVar5 * 0x2f4 + iVar3 * 0x24] =
           (&DAT_ram_00082b6c)[iVar5 * 0x2f4 + iVar3 * 0x24] & 0xfffd;
      iVar3 = iVar4;
    } while (iVar4 != 0x15);
    iVar5 = iVar5 + 1;
    puVar1 = puVar1 + 0x2f4;
  } while (iVar5 != 6);
  return;
}



/* ram:800260aa FUN_ram_800260aa */

void FUN_ram_800260aa(void)

{
  gp = 0x80b00;
  FUN_ram_80024c0e();
  DAT_ram_000807e9 = 1;
  DAT_ram_000807fc = 2;
  DAT_ram_000807f9 = 3;
  DAT_ram_000807ff = 4;
  FUN_ram_8003374c(&DAT_ram_0008d1d0,0x10,8,&DAT_ram_000808d8);
  FUN_ram_8003374c(&DAT_ram_0008d1c8,8,0x10,&DAT_ram_00080858);
  FUN_ram_8003374c(&DAT_ram_0008d1c0,4,3,&DAT_ram_0008084c);
  FUN_ram_8003374c(&DAT_ram_0008d1b8,4,3,&DAT_ram_00080840);
  FUN_ram_8003374c(&DAT_ram_0008d1b0,8,5,&DAT_ram_00080818);
  return;
}



/* ram:80026132 FUN_ram_80026132 */

void FUN_ram_80026132(void)

{
  undefined4 uVar1;
  
  gp = 0x80b00;
  uVar1 = FUN_ram_80024c0e();
  FUN_ram_80025906();
  FUN_ram_80025562(uVar1);
  FUN_ram_800260aa();
  return;
}



/* ram:80026a9e FUN_ram_80026a9e */

void FUN_ram_80026a9e(void)

{
  gp = 0x80b00;
  return;
}



/* ram:80027c68 FUN_ram_80027c68 */

uint FUN_ram_80027c68(uint param_1,int param_2)

{
  gp = 0x80b00;
  return ((param_1 & 0xff) * param_2) / 0xff |
         ((param_1 >> 8 & 0xff) * param_2) / 0xff << 8 |
         ((param_1 >> 0x10) * param_2) / 0xff << 0x10;
}



/* ram:80027c9e FUN_ram_80027c9e */

void FUN_ram_80027c9e(int param_1,int param_2)

{
  uint uVar1;
  int iVar2;
  uint uVar3;
  undefined4 *puVar4;
  
  gp = 0x80b00;
  uVar1 = 0;
  do {
    uVar3 = uVar1;
    if ((uint)*(ushort *)(param_2 + 0xa0) <= (uVar3 & 0xffff)) {
      return;
    }
    uVar1 = uVar3 + 1;
  } while (*(int *)((uVar3 + 1) * 0x10 + param_2 + -0x10) <= (param_1 + 3) * 0x100);
  puVar4 = (undefined4 *)(uVar3 * 0x10 + param_2);
  iVar2 = *(ushort *)(param_2 + 0xa0) - 1;
  for (; (int)uVar3 < iVar2; uVar3 = uVar3 + 1) {
    *puVar4 = puVar4[4];
    puVar4[1] = puVar4[5];
    puVar4[2] = puVar4[6];
    puVar4[3] = puVar4[7];
    puVar4 = puVar4 + 4;
  }
  *(short *)(param_2 + 0xa0) = (short)iVar2;
  return;
}



/* ram:80027cf2 FUN_ram_80027cf2 */

void FUN_ram_80027cf2(void)

{
  uint uVar1;
  uint uVar2;
  uint uVar3;
  uint extraout_a2;
  uint uVar4;
  uint extraout_a3;
  uint extraout_a4;
  undefined4 extraout_a5;
  uint uVar5;
  uint uVar6;
  int iVar7;
  uint uVar8;
  uint uVar9;
  int iVar10;
  int iVar11;
  int iVar12;
  uint uVar13;
  undefined8 uVar14;
  
  gp = 0x80b00;
  uVar14 = FUN_ram_80024be6();
  uVar1 = (uint)((ulonglong)uVar14 >> 0x20);
  uVar5 = (int)(extraout_a4 - extraout_a2) >> 0x1f;
  iVar10 = (uVar5 ^ extraout_a4 - extraout_a2) - uVar5;
  uVar5 = (int)(extraout_a3 - uVar1) >> 0x1f;
  iVar11 = (uVar5 ^ extraout_a3 - uVar1) - uVar5;
  uVar5 = extraout_a4;
  uVar6 = extraout_a3;
  uVar3 = uVar1;
  uVar9 = extraout_a2;
  if (iVar10 <= iVar11) {
    uVar5 = extraout_a3;
    uVar6 = extraout_a4;
    uVar3 = extraout_a2;
    uVar9 = uVar1;
  }
  uVar1 = uVar5;
  uVar2 = uVar6;
  if ((int)uVar9 <= (int)uVar5) {
    uVar1 = uVar9;
    uVar2 = uVar3;
    uVar3 = uVar6;
    uVar9 = uVar5;
  }
  uVar13 = uVar3 - uVar2;
  uVar5 = (int)uVar13 >> 0x1f;
  uVar6 = uVar9 - uVar1;
  iVar7 = ((int)(uVar6 * 0x10000) >> 0x10) / 2;
  iVar12 = 1;
  if ((int)uVar3 <= (int)uVar2) {
    iVar12 = -1;
  }
  for (; (int)uVar1 <= (int)uVar9; uVar1 = (int)((uVar1 + 1) * 0x10000) >> 0x10) {
    uVar3 = uVar2 & 0xff;
    uVar4 = uVar1 & 0xff;
    if (iVar10 <= iVar11) {
      uVar3 = uVar1 & 0xff;
      uVar4 = uVar2 & 0xff;
    }
    uVar8 = iVar7 - ((uVar5 ^ uVar13) - uVar5);
    FUN_ram_8002b1b2((int)uVar14,uVar3,uVar4,extraout_a5);
    iVar7 = (int)(uVar8 * 0x10000) >> 0x10;
    if (iVar7 < 0) {
      uVar2 = (int)((uVar2 + iVar12) * 0x10000) >> 0x10;
      iVar7 = (int)(((uVar8 & 0xffff) + (uVar6 & 0xffff)) * 0x10000) >> 0x10;
    }
  }
  return;
}



/* ram:80027dba FUN_ram_80027dba */

uint FUN_ram_80027dba(void)

{
  uint uVar1;
  undefined4 uVar2;
  undefined4 uVar3;
  uint uVar4;
  undefined4 extraout_a2;
  int iVar5;
  uint uVar6;
  ulonglong uVar7;
  
  gp = 0x80b00;
  uVar7 = FUN_ram_80024bf4();
  uVar4 = (uint)(uVar7 >> 0x20);
  iVar5 = (int)(uVar7 & 0xff000000ff);
  uVar1 = (uint)uVar7 >> 0x10 & 0xff;
  uVar2 = FUN_ram_800248e2((uVar4 >> 0x10 & 0xff) - uVar1);
  uVar2 = FUN_ram_8002429c(uVar2,extraout_a2);
  uVar3 = FUN_ram_800248e2(uVar1);
  FUN_ram_80023bfa(uVar2,uVar3);
  uVar1 = FUN_ram_8002482c();
  uVar6 = (uint)uVar7 >> 8 & 0xff;
  uVar2 = FUN_ram_800248e2((uVar4 >> 8 & 0xff) - uVar6);
  uVar2 = FUN_ram_8002429c(uVar2,extraout_a2);
  uVar3 = FUN_ram_800248e2(uVar6);
  FUN_ram_80023bfa(uVar2,uVar3);
  uVar4 = FUN_ram_8002482c();
  uVar2 = FUN_ram_800248e2((int)((uVar7 & 0xff000000ff) >> 0x20) - iVar5);
  uVar2 = FUN_ram_8002429c(uVar2,extraout_a2);
  uVar3 = FUN_ram_800248e2(iVar5);
  FUN_ram_80023bfa(uVar2,uVar3);
  uVar6 = FUN_ram_8002482c();
  return (uVar1 & 0xff) << 0x10 | (uVar4 & 0xff) << 8 | uVar6 & 0xff | 0xff000000;
}



/* ram:80027e76 FUN_ram_80027e76 */

uint FUN_ram_80027e76(void)

{
  byte bVar1;
  undefined4 uVar2;
  int iVar3;
  
  gp = 0x80b00;
  uVar2 = FUN_ram_80024c0e();
  FUN_ram_80023bfa(uVar2,uVar2);
  iVar3 = FUN_ram_8002482c();
  iVar3 = iVar3 % 0x2d0;
  if (iVar3 < 0) {
    iVar3 = iVar3 + 0x2d0;
  }
  if (0xb4 < iVar3) {
    if (0x168 < iVar3) {
      if (iVar3 < 0x21d) {
        bVar1 = (&UNK_ram_8003a100)[iVar3];
      }
      else {
        bVar1 = *(byte *)((int)&PTR_webhid_02_0d_ram_8003a538 - iVar3);
      }
      gp = 0x80b00;
      return (int)((uint)bVar1 * -0x10000) >> 0x10;
    }
    iVar3 = 0x168 - iVar3;
  }
  return (uint)(byte)(&DAT_ram_8003a268)[iVar3];
}



/* ram:80027edc FUN_ram_80027edc */

uint FUN_ram_80027edc(int param_1)

{
  byte bVar1;
  
  gp = 0x80b00;
  param_1 = param_1 % 0x2d0;
  if (param_1 < 0) {
    param_1 = param_1 + 0x2d0;
  }
  if (0xb4 < param_1) {
    if (0x168 < param_1) {
      if (param_1 < 0x21d) {
        bVar1 = (&UNK_ram_8003a100)[param_1];
      }
      else {
        bVar1 = *(byte *)((int)&PTR_webhid_02_0d_ram_8003a538 - param_1);
      }
      return (int)((uint)bVar1 * -0x10000) >> 0x10;
    }
    param_1 = 0x168 - param_1;
  }
  return (uint)(byte)(&DAT_ram_8003a268)[param_1];
}



/* ram:80027f32 FUN_ram_80027f32 */

void FUN_ram_80027f32(int param_1)

{
  gp = 0x80b00;
  FUN_ram_80027edc((param_1 + 0xb4) * 0x10000 >> 0x10);
  return;
}



/* ram:80027f3c FUN_ram_80027f3c */

uint FUN_ram_80027f3c(int param_1,int param_2)

{
  byte bVar1;
  int iVar2;
  
  gp = 0x80b00;
  if (((param_1 + 0x29U & 0xff) < 0x53) && ((param_2 + 0x29U & 0xff) < 0x53)) {
    if (param_1 < 0) {
      if (param_2 < 0) {
        return (byte)(&UNK_ram_80039b84)[param_1 * -0x2a - param_2] + 0x168;
      }
      bVar1 = (&UNK_ram_80039b84)[param_2 + param_1 * -0x2a];
      iVar2 = 0x168;
    }
    else {
      if (-1 < param_2) {
        return (uint)(byte)(&UNK_ram_80039b84)[param_2 + param_1 * 0x2a];
      }
      bVar1 = (&UNK_ram_80039b84)[param_1 * 0x2a - param_2];
      iVar2 = 0x2d0;
    }
    return (int)((iVar2 - (uint)bVar1) * 0x10000) >> 0x10;
  }
  return 0;
}



/* ram:80027fc2 FUN_ram_80027fc2 */

uint FUN_ram_80027fc2(uint param_1)

{
  int iVar1;
  uint uVar2;
  uint uVar3;
  uint uVar4;
  
  gp = 0x80b00;
  iVar1 = 0x10;
  uVar3 = 0;
  uVar4 = 0;
  do {
    uVar4 = uVar4 * 4 + (param_1 >> 0x1e);
    uVar2 = uVar3 * 4 + 1;
    param_1 = param_1 << 2;
    uVar3 = uVar3 * 2;
    if (uVar2 <= uVar4) {
      uVar4 = uVar4 - uVar2;
      uVar3 = uVar3 + 1;
    }
    iVar1 = iVar1 + -1;
  } while (iVar1 != 0);
  return uVar3 & 0xffff;
}



/* ram:80027fee FUN_ram_80027fee */

void FUN_ram_80027fee(int param_1,int param_2)

{
  gp = 0x80b00;
  FUN_ram_80027fc2(param_1 * 0x100 * param_1 * 0x100 + param_2 * 0x100 * param_2 * 0x100);
  return;
}



/* ram:80027ffe FUN_ram_80027ffe */

void FUN_ram_80027ffe(uint param_1,int *param_2)

{
  uint uVar1;
  uint uVar2;
  uint uVar3;
  undefined1 uVar4;
  int iVar5;
  uint uVar6;
  int iVar7;
  uint uVar8;
  uint uVar9;
  
  gp = 0x80b00;
  uVar6 = param_1 & 0xff;
  uVar3 = param_1 >> 8 & 0xff;
  uVar1 = param_1 >> 0x10 & 0xff;
  uVar9 = uVar3;
  if (uVar3 < uVar1) {
    uVar9 = uVar1;
  }
  uVar8 = uVar9;
  if (uVar9 < uVar6) {
    uVar8 = uVar6;
  }
  uVar2 = uVar3;
  if (uVar1 < uVar3) {
    uVar2 = uVar1;
  }
  if (uVar6 < uVar2) {
    uVar2 = uVar6;
  }
  iVar5 = uVar8 - uVar2;
  if (uVar8 == uVar2) {
    iVar7 = 0;
    uVar4 = 0;
  }
  else {
    if (uVar6 < uVar9) {
      if (uVar3 == uVar8) {
        iVar7 = (int)((uVar1 - uVar6) * 0x3c) / iVar5 + 0x78;
      }
      else {
        iVar7 = (int)((uVar6 - uVar3) * 0x3c) / iVar5 + 0xf0;
      }
    }
    else {
      iVar7 = (int)((uVar3 - uVar1) * 0x3c) / iVar5;
    }
    if (iVar7 < 0) {
      iVar7 = iVar7 + 0x168;
    }
    uVar4 = (undefined1)((iVar5 * 0x100 + -8) / (int)uVar8);
  }
  *param_2 = iVar7;
  *(undefined1 *)(param_2 + 1) = uVar4;
  *(char *)((int)param_2 + 5) = (char)uVar8;
  return;
}



/* ram:8002809a FUN_ram_8002809a */

uint FUN_ram_8002809a(uint *param_1)

{
  uint uVar1;
  int iVar2;
  uint uVar3;
  uint uVar4;
  uint uVar5;
  int iVar6;
  uint uVar7;
  uint uVar8;
  
  gp = 0x80b00;
  uVar4 = (uint)(byte)param_1[1];
  uVar7 = (uint)*(byte *)((int)param_1 + 5);
  uVar1 = uVar7;
  uVar5 = uVar7;
  if (uVar4 == 0) goto LAB_ram_8002811c;
  uVar8 = (*param_1 % 0x168) / 0x3c;
  iVar6 = uVar4 * uVar7;
  uVar3 = (int)(uVar7 * 0x100 - iVar6) >> 8;
  iVar2 = (*param_1 % 0x168) * uVar4 * uVar7;
  if ((uVar8 & 1) == 0) {
    uVar4 = (int)((uVar8 + 1) * iVar6 * -0x3c + uVar7 * 0x3c00 + iVar2) / 0x3c00;
    if (uVar8 == 2) {
      uVar1 = uVar4 & 0xff;
      goto LAB_ram_8002810e;
    }
    if (uVar8 != 4) {
      if (uVar8 == 0) {
        uVar1 = uVar3 & 0xff;
        uVar5 = uVar4 & 0xff;
        goto LAB_ram_8002811c;
      }
LAB_ram_80028174:
      uVar1 = 0;
      uVar5 = 0;
      uVar7 = 0;
      goto LAB_ram_8002811c;
    }
    uVar5 = uVar3 & 0xff;
  }
  else {
    uVar4 = (int)(iVar6 * uVar8 * 0x3c + (uVar7 * 0x3c00 - iVar2)) / 0x3c00;
    if (uVar8 == 3) {
      uVar7 = uVar4 & 0xff;
LAB_ram_8002810e:
      uVar5 = uVar7;
      uVar7 = uVar3 & 0xff;
      goto LAB_ram_8002811c;
    }
    if (uVar8 == 5) {
      uVar1 = uVar4 & 0xff;
      uVar5 = uVar3 & 0xff;
      goto LAB_ram_8002811c;
    }
    if (uVar8 != 1) goto LAB_ram_80028174;
    uVar1 = uVar3 & 0xff;
  }
  uVar7 = uVar4 & 0xff;
LAB_ram_8002811c:
  return uVar1 << 0x10 | uVar5 << 8 | uVar7 | 0xff000000;
}



/* ram:8002817c FUN_ram_8002817c */

void FUN_ram_8002817c(void)

{
  uint uVar1;
  uint uStack_8;
  undefined2 uStack_4;
  
  gp = 0x80b00;
  FUN_ram_80024c0e();
  uVar1 = FUN_ram_8003766c();
  uStack_8 = (uVar1 & 0xffff) % 0x168;
  uStack_4 = 0xffff;
  FUN_ram_8002809a(&uStack_8);
  return;
}



/* ram:800281a4 FUN_ram_800281a4 */

int FUN_ram_800281a4(void)

{
  int iVar1;
  uint uVar2;
  undefined4 uVar3;
  undefined4 uVar4;
  int *extraout_a2;
  int *piVar5;
  uint uVar6;
  undefined8 uVar7;
  undefined1 auStack_8 [5];
  undefined1 uStack_3;
  
  gp = 0x80b00;
  uVar7 = FUN_ram_80024bf4();
  uVar2 = 0;
  piVar5 = extraout_a2;
  while( true ) {
    if ((uint)*(ushort *)(extraout_a2 + 0x28) <= (uVar2 & 0xffff)) {
      return 0;
    }
    if ((piVar5[2] == (int)uVar7) &&
       (uVar6 = *piVar5 + (int)((ulonglong)uVar7 >> 0x20) * -0x100, uVar6 < 0x300)) break;
    uVar2 = uVar2 + 1;
    piVar5 = piVar5 + 4;
  }
  uVar3 = FUN_ram_800248e2(uVar6 & 0xff);
  uVar3 = FUN_ram_8002429c(uVar3,DAT_ram_8003c5fc);
  iVar1 = extraout_a2[uVar2 * 4 + 1];
  if ((int)uVar6 >> 8 == 2) {
    uVar3 = FUN_ram_800244d6(DAT_ram_8003c7bc,uVar3);
    FUN_ram_80027ffe(iVar1,auStack_8);
    uVar4 = FUN_ram_800248e2(uStack_3);
  }
  else {
    if ((int)uVar6 >> 8 == 1) {
      gp = 0x80b00;
      return iVar1;
    }
    FUN_ram_80027ffe(iVar1,auStack_8);
    uVar4 = FUN_ram_800248e2(uStack_3);
  }
  FUN_ram_8002429c(uVar4,uVar3);
  uStack_3 = FUN_ram_80024888();
  iVar1 = FUN_ram_8002809a(auStack_8);
  gp = 0x80b00;
  return iVar1;
}



/* ram:8002825a FUN_ram_8002825a */

void FUN_ram_8002825a(void)

{
  uint extraout_a2;
  uint extraout_a3;
  uint extraout_a4;
  uint uVar1;
  undefined8 uVar2;
  undefined4 uStack_8;
  undefined4 uStack_4;
  
  gp = 0x80b00;
  uVar2 = FUN_ram_80024c0e();
  uStack_8 = (undefined4)((ulonglong)uVar2 >> 0x20);
  uVar1 = (uint)uVar2;
  if (((uVar1 >> 8 & 0xffff ^ uVar1 & 0xffffff) & 0xffff) == 0) {
    uStack_4 = extraout_a2 & 0xffffff00;
  }
  else {
    uStack_4 = extraout_a2;
    if (uVar1 == 0) {
      gp = 0x80b00;
      return;
    }
  }
  uVar1 = extraout_a3;
  if (extraout_a3 < extraout_a4) {
    uVar1 = extraout_a4;
  }
  uStack_4._0_2_ = CONCAT11((char)uVar1,(undefined1)uStack_4);
  FUN_ram_8002809a(&uStack_8);
  return;
}



/* ram:8002829a FUN_ram_8002829a */

void FUN_ram_8002829a(void)

{
  byte bVar1;
  byte bVar2;
  char cVar3;
  byte bVar4;
  char cVar5;
  undefined4 uVar6;
  undefined4 uVar7;
  undefined4 uVar8;
  uint uVar9;
  uint uVar10;
  undefined1 uVar11;
  int iVar12;
  undefined4 uVar13;
  undefined4 uVar14;
  undefined4 uVar15;
  undefined4 uVar16;
  undefined4 uVar17;
  undefined4 uVar18;
  undefined4 uVar19;
  uint uVar20;
  undefined4 *puVar21;
  int *extraout_a2;
  uint uVar22;
  int iVar23;
  uint uVar24;
  uint uVar25;
  uint uVar26;
  int *piVar27;
  undefined8 uVar28;
  uint uStack_8;
  undefined2 uStack_4;
  
  gp = 0x80b00;
  uVar28 = FUN_ram_80024bde();
  puVar21 = (undefined4 *)((ulonglong)uVar28 >> 0x20);
  bVar1 = *(byte *)*puVar21;
  uVar22 = (uint)((byte *)*puVar21)[1];
  uStack_8 = 0;
  bVar2 = *(byte *)(puVar21 + 2);
  cVar3 = *(char *)((int)puVar21 + 9);
  bVar4 = *(byte *)((int)extraout_a2 + 6);
  uStack_4 = 0xffff;
  iVar23 = extraout_a2[2];
  if (*(byte *)((int)puVar21 + 10) == 0) {
    piVar27 = (int *)0x0;
    uVar24 = 0;
  }
  else {
    piVar27 = extraout_a2 + 8;
    uVar24 = puVar21[*(byte *)((int)puVar21 + 10) + 3] & 0xffffff;
    FUN_ram_80027ffe(uVar24,piVar27);
  }
  iVar12 = FUN_ram_80027edc((int)(short)((uint)iVar23 >> 8));
  uVar13 = FUN_ram_800248e2(iVar12 + 0xff);
  uVar14 = FUN_ram_80023f10(uVar13,DAT_ram_8003c600);
  uVar8 = DAT_ram_8003c7bc;
  uVar7 = DAT_ram_8003c608;
  uVar6 = DAT_ram_8003c604;
  uVar13 = DAT_ram_8003c600;
  uVar10 = (uint)(bVar1 >> 1) * -0x10000;
  for (uVar25 = 0; (uVar25 & 0xffff) < (uint)bVar1; uVar25 = uVar25 + 1) {
    uVar9 = (uint)(short)(uVar10 >> 0x10);
    if (((int)uVar28 != 0) && ((int)uVar9 < 0)) {
      uVar9 = (int)((uVar10 >> 0x10) * -0x10000) >> 0x10;
    }
    if (cVar3 == '\0') {
      uVar9 = (int)(uVar9 * -0x10000) >> 0x10;
    }
    iVar12 = FUN_ram_80027edc((int)((bVar4 * uVar9 + (iVar23 >> 5)) * 0x10000) >> 0x10);
    uVar15 = FUN_ram_800248e2(iVar12 + 0xff);
    uVar15 = FUN_ram_80023f10(uVar15,uVar13);
    for (uVar26 = 0; (uVar26 & 0xffff) < uVar22; uVar26 = uVar26 + 1) {
      uVar16 = FUN_ram_800248e2(uVar26);
      uVar17 = FUN_ram_800248e2(uVar22);
      cVar5 = *(char *)((int)puVar21 + 10);
      if (cVar5 == '\0') {
        uVar18 = FUN_ram_8002429c(uVar14,uVar6);
        uVar18 = FUN_ram_80023bfa(uVar18,uVar6);
        uVar20 = uVar25;
        if (((int)uVar28 != 0) && (uVar20 = uVar9, (int)uVar9 < 0)) {
          uVar9 = (int)(uVar9 * -0x10000) >> 0x10;
          uVar20 = uVar9;
        }
        uVar19 = FUN_ram_800248e2(uVar20 * 10);
        FUN_ram_80023bfa(uVar19,uVar18);
        uStack_8 = FUN_ram_80024888();
        uStack_8 = uStack_8 % 0x168;
      }
      uVar18 = FUN_ram_8002429c(uVar17,uVar15);
      uVar16 = FUN_ram_800244d6(uVar18,uVar16);
      uVar20 = FUN_ram_80023f10(uVar16,uVar17);
      iVar12 = FUN_ram_80024226(uVar20,0);
      if (iVar12 < 0) {
        uVar20 = uVar20 ^ 0x80000000;
      }
      uVar16 = FUN_ram_800244d6(uVar8,uVar20);
      uVar17 = FUN_ram_8002429c(uVar16,uVar7);
      uVar17 = FUN_ram_8002429c(uVar17,uVar16);
      uVar17 = FUN_ram_8002429c(uVar17,uVar16);
      FUN_ram_8002429c(uVar17,uVar16);
      uVar11 = FUN_ram_80024888();
      uStack_4 = CONCAT11(uVar11,(undefined1)uStack_4);
      if (cVar5 == '\0') {
        uVar16 = FUN_ram_8002809a(&uStack_8);
      }
      else {
        uVar16 = 0;
        if (uVar24 != 0) {
          uVar16 = FUN_ram_8002825a(uVar24,*piVar27,piVar27[1],uVar11,0x2d);
        }
      }
      FUN_ram_8002b1b2(*puVar21,uVar25 & 0xff,uVar26 & 0xff,uVar16);
    }
    uVar10 = ((uVar10 >> 0x10) + 1) * 0x10000;
  }
  extraout_a2[2] =
       (((((uint)bVar2 * 0x13) / 100 + 1) * 5 + (uint)*(ushort *)(extraout_a2 + 1)) * 0x100) /
       (*extraout_a2 + 10U) + extraout_a2[2];
  FUN_ram_80024c1a();
  return;
}



/* ram:800284ea FUN_ram_800284ea */

void FUN_ram_800284ea(void)

{
  int iVar1;
  undefined4 uVar2;
  uint uVar3;
  uint extraout_a2;
  uint extraout_a3;
  uint uVar4;
  undefined4 extraout_a4;
  int iVar5;
  int iVar6;
  undefined8 uVar7;
  
  gp = 0x80b00;
  uVar7 = FUN_ram_80024be6();
  uVar3 = (uint)((ulonglong)uVar7 >> 0x20);
  uVar2 = (undefined4)uVar7;
  uVar4 = extraout_a3 & 0xffff;
  iVar6 = (int)(((uVar3 & 0xffff) - uVar4) * 0x10000) >> 0x10;
  iVar5 = (int)(((uVar3 & 0xffff) + uVar4) * 0x10000) >> 0x10;
  FUN_ram_80027cf2(uVar2,iVar6);
  FUN_ram_80027cf2(uVar2,uVar3,(int)(((extraout_a2 & 0xffff) - uVar4) * 0x10000) >> 0x10,iVar5,
                   extraout_a2,extraout_a4);
  iVar1 = (int)((uVar4 + (extraout_a2 & 0xffff)) * 0x10000) >> 0x10;
  FUN_ram_80027cf2(uVar2,iVar5,extraout_a2,uVar3,iVar1,extraout_a4);
  FUN_ram_80027cf2(uVar2,uVar3,iVar1,iVar6,extraout_a2,extraout_a4);
  return;
}



/* ram:80028b02 FUN_ram_80028b02 */

uint FUN_ram_80028b02(int param_1,int param_2,uint param_3)

{
  uint uVar1;
  
  gp = 0x80b00;
  if (param_3 < 0xb4) {
    uVar1 = param_1 + (int)((param_2 - param_1) * param_3) / 0xb4;
  }
  else {
    uVar1 = (int)((param_3 - 0xb4) * (param_2 - param_1)) / -0xb4 + param_2;
  }
  return uVar1 & 0xff;
}



/* ram:8002a7ee FUN_ram_8002a7ee */

void FUN_ram_8002a7ee(void)

{
  byte bVar1;
  byte bVar2;
  int iVar3;
  uint uVar4;
  int extraout_a2;
  int extraout_a3;
  int extraout_a4;
  undefined4 extraout_a5;
  byte *pbVar5;
  int iVar6;
  undefined8 uVar7;
  
  gp = 0x80b00;
  uVar7 = FUN_ram_80024bde();
  pbVar5 = (byte *)*(undefined4 *)uVar7;
  bVar1 = *pbVar5;
  bVar2 = pbVar5[1];
  for (iVar3 = -extraout_a4; iVar3 <= extraout_a4; iVar3 = iVar3 + 1) {
    for (iVar6 = -extraout_a3; iVar6 <= extraout_a3; iVar6 = iVar6 + 1) {
      if (((uint)(iVar3 + extraout_a2) < (uint)bVar2) &&
         (uVar4 = iVar6 + (int)((ulonglong)uVar7 >> 0x20), uVar4 < bVar1)) {
        FUN_ram_8002b1b2(*(undefined4 *)uVar7,uVar4 & 0xff,iVar3 + extraout_a2 & 0xff,extraout_a5);
      }
    }
  }
  FUN_ram_80024c1a();
  return;
}



/* ram:8002b1b2 FUN_ram_8002b1b2 */

void FUN_ram_8002b1b2(byte *param_1,uint param_2,uint param_3,undefined4 param_4)

{
  gp = 0x80b00;
  if ((param_2 < *param_1) && (param_3 < param_1[1])) {
    *(undefined4 *)((*param_1 * param_3 + param_2) * 4 + *(int *)(param_1 + 4)) = param_4;
  }
  return;
}



/* ram:8002b1d2 FUN_ram_8002b1d2 */

undefined4 FUN_ram_8002b1d2(byte *param_1,uint param_2,uint param_3)

{
  gp = 0x80b00;
  if ((param_2 < *param_1) && (param_3 < param_1[1])) {
    return *(undefined4 *)((*param_1 * param_3 + param_2) * 4 + *(int *)(param_1 + 4));
  }
  return 0;
}



/* ram:8002b1fa FUN_ram_8002b1fa */

void FUN_ram_8002b1fa(byte *param_1,undefined4 param_2)

{
  byte bVar1;
  byte bVar2;
  int iVar3;
  int iVar4;
  int iVar5;
  
  gp = 0x80b00;
  bVar1 = param_1[1];
  for (iVar4 = 0; iVar4 < (int)(uint)bVar1; iVar4 = iVar4 + 1) {
    bVar2 = *param_1;
    iVar5 = (uint)bVar2 * iVar4 * 4;
    for (iVar3 = 0; iVar3 < (int)(uint)bVar2; iVar3 = iVar3 + 1) {
      *(undefined4 *)(*(int *)(param_1 + 4) + iVar5) = param_2;
      iVar5 = iVar5 + 4;
    }
  }
  return;
}



/* ram:8002b31c FUN_ram_8002b31c */

void FUN_ram_8002b31c(void)

{
  gp = 0x80b00;
  FUN_ram_80024c0e();
  DAT_ram_0008d208 = FUN_ram_8003398c();
  return;
}



/* ram:8002b830 FUN_ram_8002b830 */

void FUN_ram_8002b830(void)

{
  uint uVar1;
  undefined4 uVar2;
  int *piVar3;
  int extraout_a2;
  int extraout_a3;
  uint extraout_a4;
  uint uVar4;
  uint *puVar5;
  undefined4 *puVar6;
  uint uVar7;
  uint uVar8;
  undefined8 uVar9;
  uint uStack_8;
  uint uStack_4;
  
  gp = 0x80b00;
  uVar9 = FUN_ram_80024bde();
  uVar7 = (uint)((ulonglong)uVar9 >> 0x24);
  puVar6 = (undefined4 *)(extraout_a2 + 4);
  do {
    puVar5 = (uint *)*puVar6;
    if ((puVar5 == (uint *)0x0) || (uVar8 = puVar6[1], uVar8 == 0xffff)) break;
    if ((extraout_a3 != 1) || (extraout_a4 == (uVar8 >> 1 & 0x7f))) {
      uVar4 = uVar8 >> 0xe & 3;
      if ((uVar4 == 2) || (uVar4 == 3)) {
        uVar4 = *puVar5;
      }
      else if (uVar4 == 1) {
        uVar4 = (uint)(ushort)*puVar5;
      }
      else {
        uVar4 = (uint)(byte)*puVar5;
      }
      uStack_8 = 0;
      uStack_4 = 0;
      piVar3 = (int *)((int)uVar9 + 0x18);
      uVar1 = 1;
      while( true ) {
        if (uVar7 <= uVar1) goto LAB_ram_8002b8a8;
        if (piVar3[-2] == 0xffffffff) break;
        if ((uVar8 == piVar3[-2]) && (*piVar3 == -1)) {
          if (uVar4 == piVar3[-1]) goto LAB_ram_8002b912;
          uStack_8 = 0;
          uStack_4 = 0;
          FUN_ram_8003383c(piVar3,8,&uStack_8);
        }
        uVar1 = uVar1 + 1;
        piVar3 = piVar3 + 4;
      }
      while( true ) {
        if (uVar7 <= uVar1) goto LAB_ram_8002b8a8;
        piVar3 = (int *)(uVar1 * 0x10 + (int)uVar9);
        if (((*piVar3 == -1) && (piVar3[1] == -1)) && (piVar3[2] == -1)) break;
        uVar1 = uVar1 + 1;
      }
      uStack_8 = uVar8;
      uStack_4 = uVar4;
      FUN_ram_8003383c(piVar3,8,&uStack_8);
    }
LAB_ram_8002b912:
    puVar6 = puVar6 + 4;
  } while (puVar6 != (undefined4 *)(extraout_a2 + 0x804));
  uVar2 = 0;
LAB_ram_8002b860:
  FUN_ram_80024c1a(uVar2);
  return;
LAB_ram_8002b8a8:
  uVar2 = 0xffffffff;
  goto LAB_ram_8002b860;
}



/* ram:8002b91a FUN_ram_8002b91a */

void FUN_ram_8002b91a(void)

{
  uint *puVar1;
  uint uVar2;
  int extraout_a2;
  int extraout_a3;
  uint extraout_a4;
  uint uVar3;
  int *piVar4;
  uint uVar5;
  uint *puVar6;
  uint uVar7;
  undefined8 uVar8;
  
  gp = 0x80b00;
  uVar8 = FUN_ram_80024c0e();
  piVar4 = (int *)(extraout_a2 + 4);
  uVar2 = (uint)((ulonglong)uVar8 >> 0x24);
LAB_ram_8002b938:
  puVar1 = (uint *)*piVar4;
  if (puVar1 == (uint *)0x0) {
    gp = 0x80b00;
    return;
  }
  uVar3 = piVar4[1];
  if (uVar3 == 0xffff) {
    gp = 0x80b00;
    return;
  }
  if (extraout_a3 == 0) {
    uVar5 = piVar4[2];
    for (uVar7 = 1; uVar7 < uVar2; uVar7 = uVar7 + 1) {
      puVar6 = (uint *)(uVar7 * 0x10 + (int)uVar8);
      if (*puVar6 == 0xffffffff) break;
      if ((uVar3 == *puVar6) && (puVar6[2] == 0xffffffff)) goto LAB_ram_8002b984;
    }
    goto LAB_ram_8002b954;
  }
  if (extraout_a3 != 1) {
    uVar5 = piVar4[2];
    goto LAB_ram_8002b954;
  }
  if (extraout_a4 == (uVar3 >> 1 & 0x7f)) {
    uVar5 = piVar4[2];
    for (uVar7 = 1; uVar7 < uVar2; uVar7 = uVar7 + 1) {
      puVar6 = (uint *)(uVar7 * 0x10 + (int)uVar8);
      if (*puVar6 == 0xffffffff) break;
      if ((uVar3 == *puVar6) && (puVar6[2] == 0xffffffff)) goto LAB_ram_8002b984;
    }
    goto LAB_ram_8002b954;
  }
  goto LAB_ram_8002b9d2;
LAB_ram_8002b984:
  uVar5 = puVar6[1];
LAB_ram_8002b954:
  uVar3 = uVar3 >> 0xe & 3;
  if ((uVar3 == 2) || (uVar3 == 3)) {
    *puVar1 = uVar5;
  }
  else if (uVar3 == 1) {
    *(short *)puVar1 = (short)uVar5;
  }
  else {
    *(char *)puVar1 = (char)uVar5;
  }
LAB_ram_8002b9d2:
  piVar4 = piVar4 + 4;
  if (piVar4 == (int *)(extraout_a2 + 0x804)) {
    return;
  }
  goto LAB_ram_8002b938;
}



/* ram:8002b9e2 FUN_ram_8002b9e2 */

void FUN_ram_8002b9e2(int *param_1,undefined4 param_2,undefined4 param_3)

{
  undefined4 uVar1;
  
  gp = 0x80b00;
  if ((*param_1 == 0x20250508) && (param_1[1] == 0x20260901)) {
    uVar1 = 0;
  }
  else {
    uVar1 = 2;
  }
  FUN_ram_8002b91a(param_1,param_2,param_3,uVar1,0);
  return;
}



/* ram:8002ba18 FUN_ram_8002ba18 */

void FUN_ram_8002ba18(void)

{
  int *piVar1;
  int iVar2;
  undefined4 uVar3;
  undefined4 extraout_a2;
  undefined8 uVar4;
  undefined4 uStack_8;
  undefined4 uStack_4;
  
  gp = 0x80b00;
  uVar4 = FUN_ram_80024c0e();
  uVar3 = (undefined4)((ulonglong)uVar4 >> 0x20);
  piVar1 = (int *)uVar4;
  if (((*piVar1 != 0x20250508) || (piVar1[1] != 0x20260901)) ||
     (iVar2 = FUN_ram_8002b830(), iVar2 != 0)) {
    uStack_8 = 0x20250508;
    uStack_4 = 0x20260901;
    FUN_ram_80033812(piVar1,uVar3);
    FUN_ram_8003383c(piVar1,8,&uStack_8);
    iVar2 = FUN_ram_8002b830(piVar1,uVar3,extraout_a2,0,0);
    if (iVar2 != 0) {
      FUN_ram_80037546(&DAT_ram_80038b08);
    }
  }
  return;
}



/* ram:8002ba92 FUN_ram_8002ba92 */

void FUN_ram_8002ba92(void)

{
  gp = 0x80b00;
  return;
}



/* ram:8002ba94 FUN_ram_8002ba94 */

void FUN_ram_8002ba94(void)

{
  gp = 0x80b00;
  return;
}



/* ram:8002ba96 FUN_ram_8002ba96 */

void FUN_ram_8002ba96(void)

{
  int *piVar1;
  
  gp = 0x80b00;
  FUN_ram_80024c0e();
  piVar1 = (int *)(&DAT_ram_8003a388)[(uint)DAT_ram_00082b5c * 3];
  FUN_ram_8002b9e2(piVar1,0x1000,&PTR_s__ram_80038be4_ram_80039a24);
  FUN_ram_8002b9e2(piVar1,0x1000,&PTR_s__ram_80038be4_ram_8003bf40);
  if ((*piVar1 == 0x20250508) && (piVar1[1] == 0x20260901)) {
    gp = 0x80b00;
    return;
  }
  FUN_ram_8002ba92(DAT_ram_00082b5c);
  return;
}



/* ram:8002bb46 FUN_ram_8002bb46 */

void FUN_ram_8002bb46(void)

{
  byte bVar1;
  undefined2 *puVar2;
  int iVar3;
  
  gp = 0x80b00;
  FUN_ram_80024bf4();
  FUN_ram_80033868((&DAT_ram_8003a38c)[(uint)DAT_ram_00082b5c * 3],0x100,&DAT_ram_000828d0);
  FUN_ram_80033868((&DAT_ram_8003a38c)[(uint)DAT_ram_00082b5c * 3] + 0x100,0xf00,&DAT_ram_000819d0);
  puVar2 = &DAT_ram_000828d0;
  iVar3 = 0;
  do {
    bVar1 = (&DAT_ram_000828dc)[iVar3 * 0x10];
    puVar2[4] = 0;
    puVar2[5] = 0;
    (&DAT_ram_000828dc)[iVar3 * 0x10] = bVar1 & 0xfc;
    iVar3 = iVar3 + 1;
    puVar2 = puVar2 + 8;
  } while (iVar3 != 0x10);
  FUN_ram_80037546("Loading Config[%d] Macro.\r\n",DAT_ram_00082b5c);
  return;
}



/* ram:8002bc58 FUN_ram_8002bc58 */

void FUN_ram_8002bc58(void)

{
  undefined2 *puVar1;
  int *piVar2;
  char *pcVar3;
  undefined2 *puVar4;
  undefined2 *puVar5;
  undefined2 *puVar6;
  undefined2 *puVar7;
  undefined2 *puVar8;
  int iVar9;
  int iVar10;
  int iVar11;
  uint uVar12;
  
  gp = 0x80b00;
  FUN_ram_80024bf4();
  uVar12 = (uint)DAT_ram_00082b5c;
  piVar2 = (int *)(&DAT_ram_8003a390)[uVar12 * 3];
  if (*piVar2 == 0x20250508) {
    if (piVar2[1] == 0x20260901) {
      FUN_ram_80033868(piVar2 + 2,0x16a4,&DAT_ram_00084edc);
      pcVar3 = "Loading Config[%d] KeyParam.\r\n";
      goto switchD_ram_800334ea_default;
    }
  }
  FUN_ram_80024cb6(&DAT_ram_00084edc,0,0x16a4);
  puVar5 = &DAT_ram_8003ba10;
  puVar1 = &DAT_ram_00084edc;
  puVar4 = &DAT_ram_8003b620;
  iVar9 = 0;
  do {
    puVar6 = puVar4;
    puVar7 = puVar5;
    puVar8 = puVar1;
    iVar10 = 0;
    do {
      *puVar8 = *puVar7;
      puVar8[1] = puVar7[0x7e];
      puVar8[2] = puVar7[0xfc];
      puVar8[3] = puVar7[0x17a];
      puVar8[4] = *puVar6;
      puVar8[5] = puVar6[0x7e];
      puVar8[6] = puVar6[0xfc];
      puVar8[7] = puVar6[0x17a];
      iVar11 = iVar10 + 1;
      (&DAT_ram_00082b6c)[iVar9 * 0x2f4 + iVar10 * 0x24] =
           (&DAT_ram_00082b6c)[iVar9 * 0x2f4 + iVar10 * 0x24] & 0xffef;
      puVar6 = puVar6 + 1;
      puVar7 = puVar7 + 1;
      puVar8 = puVar8 + 0x17;
      iVar10 = iVar11;
    } while (iVar11 != 0x15);
    iVar9 = iVar9 + 1;
    puVar5 = puVar5 + 0x15;
    puVar1 = puVar1 + 0x1e3;
    puVar4 = puVar4 + 0x15;
  } while (iVar9 != 6);
  FUN_ram_8003530c(uVar12);
  pcVar3 = "Config[%d] KeyParam version mismatch, using default data.\r\n";
switchD_ram_800334ea_default:
  FUN_ram_80037546(pcVar3,DAT_ram_00082b5c);
  FUN_ram_8002ba94();
  return;
}



/* ram:8002be1c FUN_ram_8002be1c */

void FUN_ram_8002be1c(void)

{
  gp = 0x80b00;
  FUN_ram_80024c0e();
  FUN_ram_8002b9e2(0x800a0000,0x1000,&PTR_s__ram_80038be4_ram_8003abb8);
  FUN_ram_8002b9e2(0x800a0000,0x1000,&PTR_s__ram_80038be4_ram_8003a9a8);
  return;
}



/* ram:8002be48 FUN_ram_8002be48 */

void FUN_ram_8002be48(void)

{
  gp = 0x80b00;
  FUN_ram_80024c0e();
  FUN_ram_8002ba18(0x800a0000,0x1000,&PTR_s__ram_80038be4_ram_8003abb8);
  FUN_ram_8002ba18(0x800a0000,0x1000,&PTR_s__ram_80038be4_ram_8003a9a8);
  return;
}



/* ram:8002be74 FUN_ram_8002be74 */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void FUN_ram_8002be74(void)

{
  int iVar1;
  undefined2 uVar2;
  ushort uVar3;
  undefined4 uVar4;
  undefined4 uVar5;
  undefined2 *puVar6;
  undefined2 *puVar7;
  undefined4 uVar8;
  undefined4 uVar9;
  char cVar10;
  undefined2 *puVar11;
  undefined2 *puVar12;
  uint uVar13;
  undefined8 uVar14;
  
  gp = 0x80b00;
  FUN_ram_80024bde();
  uVar5 = DAT_ram_8003c7a4;
  uVar4 = DAT_ram_8003c7a0;
  if ((_DAT_ram_800a1000 == 0x20250508) && (_DAT_ram_800a1004 == 0x20260901)) {
    FUN_ram_80033868(0x800a1008,0x4ec,&DAT_ram_00086580);
    iVar1 = -0x418;
  }
  else {
    puVar6 = &DAT_ram_00086580;
    puVar11 = &DAT_ram_00082b6c;
    do {
      cVar10 = '\x15';
      puVar7 = puVar6;
      puVar12 = puVar11;
      do {
        uVar3 = DAT_ram_00082b64;
        uVar2 = DAT_ram_00082b60;
        uVar13 = (uint)DAT_ram_00082b64;
        puVar7[3] = 0;
        *puVar7 = uVar2;
        uVar2 = DAT_ram_00082b62;
        puVar7[2] = uVar3;
        *(undefined1 *)(puVar7 + 4) = 0;
        puVar7[1] = uVar2;
        uVar8 = FUN_ram_80024998(uVar13);
        uVar9 = FUN_ram_800248e2(uVar13 + 0xffff);
        FUN_ram_80023f10(uVar8,uVar9);
        FUN_ram_80024a32();
        uVar14 = FUN_ram_8003595e();
        FUN_ram_80023434(uVar4,uVar5,(int)uVar14,(int)((ulonglong)uVar14 >> 0x20));
        uVar8 = FUN_ram_80024ac8();
        cVar10 = cVar10 + -1;
        *(undefined4 *)(puVar12 + 2) = uVar8;
        puVar7 = puVar7 + 5;
        puVar12 = puVar12 + 0x24;
      } while (cVar10 != '\0');
      puVar6 = puVar6 + 0x69;
      puVar11 = puVar11 + 0x2f4;
    } while (puVar6 != (undefined2 *)0x86a6c);
    iVar1 = -0x400;
  }
  FUN_ram_80037662("AE64 Pro" + iVar1 + 4);
  FUN_ram_80024c1a();
  return;
}



/* ram:8002bfc2 FUN_ram_8002bfc2 */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void FUN_ram_8002bfc2(void)

{
  uint uVar1;
  uint uVar2;
  int iVar3;
  
  gp = 0x80b00;
  FUN_ram_80024c0e();
  uVar2 = (uint)DAT_ram_8003be11;
  uVar1 = (uint)DAT_ram_8003be10;
  if ((_DAT_ram_800a2000 == 0x20250508) && (_DAT_ram_800a2004 == 0x20260901)) {
    FUN_ram_80037662("Loading Comm UdefRgb.\r");
    FUN_ram_80033868(0x800a2200,uVar1 * uVar2 * 4,PTR_DAT_ram_0008ced0_ram_8003be18);
    FUN_ram_80033868(0x800a2400,(uint)DAT_ram_8003be45 * (uint)DAT_ram_8003be44 * 4,
                     PTR_DAT_ram_0008cad0_ram_8003be4c);
  }
  else {
    for (iVar3 = 0; iVar3 != uVar1 * uVar2; iVar3 = iVar3 + 1) {
      *(undefined4 *)(PTR_DAT_ram_0008ced0_ram_8003be18 + iVar3 * 4) = 0;
      *(undefined4 *)(PTR_DAT_ram_0008cd68_ram_8003be1c + iVar3 * 4) = 0;
    }
    uVar1 = (uint)DAT_ram_8003be44;
    uVar2 = (uint)DAT_ram_8003be45;
    for (iVar3 = 0; uVar2 * uVar1 != iVar3; iVar3 = iVar3 + 1) {
      *(undefined4 *)(PTR_DAT_ram_0008cad0_ram_8003be4c + iVar3 * 4) = 0;
      *(undefined4 *)(PTR_DAT_ram_0008ca38_ram_8003be50 + iVar3 * 4) = 0;
    }
    FUN_ram_80037662("Comm UdefRgb version mismatch, using default data.\r");
  }
  return;
}



/* ram:8002c170 FUN_ram_8002c170 */

void FUN_ram_8002c170(void)

{
  undefined4 *puVar1;
  undefined1 uVar2;
  undefined4 *puVar3;
  int iVar4;
  
  gp = 0x80b00;
  iVar4 = FUN_ram_80024bf4();
  uVar2 = DAT_ram_00082b69;
  if (iVar4 == 0) {
    FUN_ram_80033812(0x800a0000,0x1000);
    puVar3 = &DAT_ram_8003a388;
    FUN_ram_80033812(&DAT_ram_800a2000,0x1000);
    do {
      FUN_ram_80033812(*puVar3,0x1000);
      FUN_ram_80033812(puVar3[1],0x1000);
      puVar1 = puVar3 + 2;
      puVar3 = puVar3 + 3;
      FUN_ram_80033812(*puVar1,0x2000);
    } while (puVar3 != (undefined4 *)&UNK_ram_8003a3b8);
  }
  FUN_ram_8002be1c();
  FUN_ram_8002be74();
  FUN_ram_8002bfc2();
  FUN_ram_8002ba96();
  FUN_ram_8002bb46();
  FUN_ram_8002bc58();
  if (iVar4 == 0) {
    DAT_ram_00082b69 = uVar2;
    FUN_ram_8002be48();
  }
  return;
}



/* ram:8002c1ee FUN_ram_8002c1ee */

void FUN_ram_8002c1ee(void)

{
  int iVar1;
  int iVar2;
  undefined1 auStack_100 [256];
  
  gp = 0x80b00;
  FUN_ram_80024c0e();
  FUN_ram_80037546(&DAT_ram_80038cb4);
  FUN_ram_80033812(0x80060000,0x40000);
  iVar1 = -0x7ffe0000;
  do {
    FUN_ram_80033868(iVar1,0x100,auStack_100);
    iVar2 = iVar1 + 0x40000;
    iVar1 = iVar1 + 0x100;
    FUN_ram_8003383c(iVar2,0x100,auStack_100);
  } while (iVar1 != -0x7ffa0000);
  FUN_ram_80037546(&DAT_ram_80038cd4);
  return;
}



/* ram:8002c24c FUN_ram_8002c24c */

void FUN_ram_8002c24c(void)

{
  undefined4 uStack_8;
  undefined4 uStack_4;
  
  gp = 0x80b00;
  FUN_ram_80024c0e();
  FUN_ram_80033812(0x80020000,0x1000);
  uStack_8 = 0xa9b8c7d6;
  uStack_4 = 0;
  FUN_ram_8003383c(0x80020000,8,&uStack_8);
  return;
}



/* ram:8002c27a FUN_ram_8002c27a */

void FUN_ram_8002c27a(void)

{
  undefined4 uVar1;
  
  gp = 0x80b00;
  uVar1 = FUN_ram_80024c0e();
  FUN_ram_80033812(0x8001f000,0x1000);
  FUN_ram_8003383c(0x8001f000,0x14,uVar1);
  return;
}



/* ram:8002c8cc webhid_01_01 */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void webhid_01_01(void)

{
  gp = 0x80b00;
  _DAT_ram_000810d2 = 0x201;
  DAT_ram_000810d4._0_2_ = 1;
  return;
}



/* ram:8002c8e0 webhid_02_02 */

void webhid_02_02(void)

{
  gp = 0x80b00;
  if (DAT_ram_00081112 != '\0') {
    DAT_ram_000810d2 = 0xff;
    return;
  }
  DAT_ram_000810d2 = 0;
  if (DAT_ram_00081113 != '\0') {
    DAT_ram_000810d3 = 0xff;
    return;
  }
  DAT_ram_000810d3 = 0;
  return;
}



/* ram:8002c90e webhid_02_04 */

void webhid_02_04(void)

{
  gp = 0x80b00;
  if (2 < DAT_ram_00081112) {
    DAT_ram_000810d2 = 0xff;
    return;
  }
  DAT_ram_000810d2 = DAT_ram_00081112;
  DAT_ram_000810d3 = DAT_ram_00082b5d;
  if (DAT_ram_00081112 != 1) {
    if (DAT_ram_00081112 != 2) {
      DAT_ram_000810d3 = 2;
      return;
    }
    DAT_ram_000810d3 = 0xff;
    if ((DAT_ram_00081113 < 2) &&
       (DAT_ram_000810d3 = DAT_ram_00082b5d, DAT_ram_00082b5d != DAT_ram_00081113)) {
      DAT_ram_00082b5d = DAT_ram_00081113;
      DAT_ram_0008d284 = DAT_ram_0008d284 | 8;
      DAT_ram_000810d3 = DAT_ram_00081113;
      if (DAT_ram_00081113 == 0) {
        DAT_ram_0008d278 = DAT_ram_0008d278 | 2;
      }
      else {
        DAT_ram_0008d278 = DAT_ram_0008d278 | 4;
        DAT_ram_0008493c = DAT_ram_0008493c & 0xffef;
      }
    }
  }
  return;
}



/* ram:8002c9b0 webhid_02_06 */

void webhid_02_06(void)

{
  short sVar1;
  int iVar2;
  uint uVar3;
  int iVar4;
  uint uVar5;
  undefined2 *puVar6;
  undefined2 *puVar7;
  uint *puVar8;
  uint uVar9;
  
  gp = 0x80b00;
  if (1 < DAT_ram_00081112) {
    DAT_ram_000810d2 = 0xff;
    return;
  }
  DAT_ram_000810d2 = DAT_ram_00081112;
  if (DAT_ram_00081112 == 1) {
    DAT_ram_0008d280 = DAT_ram_0008d280 & 0xfffffffb | 0x200;
    uVar9 = 0;
    iVar4 = 0;
    uVar3 = DAT_ram_0008d284;
    do {
      iVar2 = 0;
      do {
        uVar5 = *(uint *)(&DAT_ram_00082b6c + iVar4 * 0x2f4 + iVar2 * 0x24) & 1;
        if ((uVar5 != 0) && ((*(uint *)(&DAT_ram_00082b6c + iVar4 * 0x2f4 + iVar2 * 0x24) & 8) != 0)
           ) {
          uVar3 = uVar3 | 0x10;
          uVar9 = uVar5;
        }
        iVar2 = iVar2 + 1;
      } while (iVar2 != 0x15);
      iVar4 = iVar4 + 1;
    } while (iVar4 != 6);
    if (uVar9 != 0) {
      DAT_ram_0008d284 = uVar3;
      return;
    }
  }
  else {
    DAT_ram_0008d280 = DAT_ram_0008d280 & 0xfffffdff | 4;
    puVar7 = &DAT_ram_00082b6c;
    iVar4 = 0;
    do {
      iVar2 = 0;
      puVar6 = puVar7;
      do {
        puVar8 = (uint *)(&DAT_ram_00082b6c + iVar4 * 0x2f4 + iVar2 * 0x24);
        if ((*puVar8 & 1) != 0) {
          sVar1 = puVar6[0x10];
          puVar6[0xf] = sVar1;
          *(ushort *)puVar8 = (ushort)*puVar8 & 0xfff7;
          puVar6[0x10] = sVar1 + -0x640;
        }
        iVar2 = iVar2 + 1;
        puVar6 = puVar6 + 0x24;
      } while (iVar2 != 0x15);
      iVar4 = iVar4 + 1;
      puVar7 = puVar7 + 0x2f4;
    } while (iVar4 != 6);
  }
  return;
}



/* ram:8002ca9e webhid_02_07 */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void webhid_02_07(void)

{
  gp = 0x80b00;
  if (DAT_ram_00081112 != '\0') {
    _DAT_ram_000810d2 = CONCAT11(DAT_ram_000810d3,0xff);
    return;
  }
  _DAT_ram_000810d2 = 0;
  return;
}



/* ram:8002cab6 webhid_02_08 */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void webhid_02_08(void)

{
  gp = 0x80b00;
  if (DAT_ram_00081112 != '\0') {
    _DAT_ram_000810d2 = CONCAT11(DAT_ram_000810d3,0xff);
    return;
  }
  _DAT_ram_000810d2 = 0x200;
  DAT_ram_000810d4._0_1_ = 0;
  DAT_ram_000810d4._1_1_ = (char)DAT_ram_8003be34;
  DAT_ram_000810d4._2_2_ = _DAT_ram_8003be10 >> 8 | _DAT_ram_8003be10 << 8;
  DAT_ram_000810d8._0_1_ = 1;
  DAT_ram_000810d8._1_1_ = (char)DAT_ram_8003be68;
  DAT_ram_000810d8._2_2_ = _DAT_ram_8003be44 >> 8 | _DAT_ram_8003be44 << 8;
  return;
}



/* ram:8002cb10 webhid_02_09 */

void webhid_02_09(void)

{
  gp = 0x80b00;
  if (1 < DAT_ram_00081112) {
    DAT_ram_000810d2 = 0xff;
    return;
  }
  DAT_ram_000810d2 = DAT_ram_00081112;
  if (DAT_ram_00081112 != 1) {
    DAT_ram_00082b60 = (ushort)((DAT_ram_00081114 & 0xff) << 8) | (ushort)DAT_ram_00081113;
    DAT_ram_00082b62 = (undefined2)(DAT_ram_00081114 >> 8);
    DAT_ram_00082b64 = CONCAT11((undefined1)DAT_ram_00081118,(char)(DAT_ram_00081114 >> 0x18));
    DAT_ram_0008d284 = DAT_ram_0008d284 | 0x40;
  }
  DAT_ram_000810d3 = (char)DAT_ram_00082b60;
  DAT_ram_000810d4._0_1_ = (char)(DAT_ram_00082b60 >> 8);
  DAT_ram_000810d4._1_1_ = (char)DAT_ram_00082b62;
  DAT_ram_000810d4._3_1_ = (char)DAT_ram_00082b64;
  DAT_ram_000810d4._2_1_ = (char)((ushort)DAT_ram_00082b62 >> 8);
  DAT_ram_000810d8._0_1_ = (char)((ushort)DAT_ram_00082b64 >> 8);
  return;
}



/* ram:8002cb9e webhid_02_0a */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void webhid_02_0a(void)

{
  gp = 0x80b00;
  if (DAT_ram_00081112 != '\0') {
    _DAT_ram_000810d2 = CONCAT11(DAT_ram_000810d3,0xff);
    return;
  }
  _DAT_ram_000810d2 = 0x100;
  return;
}



/* ram:8002cbba webhid_02_0b */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void webhid_02_0b(void)

{
  gp = 0x80b00;
  if (DAT_ram_00081112 != '\0') {
    _DAT_ram_000810d2 = CONCAT11(DAT_ram_000810d3,0xff);
    return;
  }
  _DAT_ram_000810d2 = 0x200;
  return;
}



/* ram:8002cbd6 webhid_02_0c */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void webhid_02_0c(void)

{
  gp = 0x80b00;
  if (DAT_ram_00081112 != '\0') {
    _DAT_ram_000810d2 = CONCAT11(DAT_ram_000810d3,0xff);
    return;
  }
  _DAT_ram_000810d2 = 0x100;
  DAT_ram_000810d4._0_1_ = 1;
  return;
}



/* ram:8002cbf8 webhid_02_0d */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void webhid_02_0d(void)

{
  gp = 0x80b00;
  if (1 < DAT_ram_00081112) {
    DAT_ram_000810d2 = 0xff;
    return;
  }
  DAT_ram_000810d2 = DAT_ram_00081112;
  if (DAT_ram_00081112 == 0) {
    DAT_ram_00082b66 = _DAT_ram_00081113;
    DAT_ram_0008d284 = DAT_ram_0008d284 | 8;
  }
  DAT_ram_000810d3 = (char)DAT_ram_00082b66;
  DAT_ram_000810d4._0_1_ = (char)((ushort)DAT_ram_00082b66 >> 8);
  return;
}



/* ram:8002cc50 webhid_02_0e */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void webhid_02_0e(void)

{
  gp = 0x80b00;
  if (DAT_ram_00081112 != '\0') {
    _DAT_ram_000810d2 = CONCAT11(DAT_ram_000810d3,0xff);
    return;
  }
  _DAT_ram_000810d2 = 0x1000;
  DAT_ram_000810d4._0_2_ = 0x3c0;
  return;
}



/* ram:8002cc72 webhid_02_10 */

void webhid_02_10(void)

{
  gp = 0x80b00;
  if (1 < DAT_ram_00081112) {
    DAT_ram_000810d2 = 0xff;
    return;
  }
  DAT_ram_000810d2 = DAT_ram_00081112;
  if (DAT_ram_00081112 != 1) {
    if (DAT_ram_00081113 == '\0') {
      DAT_ram_0008d280 = DAT_ram_0008d280 & 0xfffff7ff;
    }
    else {
      DAT_ram_0008d280 = DAT_ram_0008d280 | 0x800;
    }
    DAT_ram_00082b69 = (byte)(DAT_ram_0008d280 >> 0xb) & 1;
    DAT_ram_0008d284 = DAT_ram_0008d284 | 8;
  }
  if ((int)(DAT_ram_0008d280 << 0x14) < 0) {
    DAT_ram_000810d3 = 1;
    return;
  }
  DAT_ram_000810d3 = 0;
  return;
}



/* ram:8002ccec webhid_03_01 */

void webhid_03_01(void)

{
  undefined2 uVar1;
  undefined *puVar2;
  undefined *puVar3;
  undefined2 *puVar4;
  
  gp = 0x80b00;
  if (3 < DAT_ram_00081112) {
    DAT_ram_000810d2 = 0xff;
    return;
  }
  DAT_ram_000810d2 = DAT_ram_00081112;
  if (5 < DAT_ram_00081113) {
    DAT_ram_000810d3 = 0xff;
    return;
  }
  DAT_ram_000810d3 = DAT_ram_00081113;
  puVar4 = &DAT_ram_00084edc +
           (uint)DAT_ram_00082b5d * 4 + (uint)DAT_ram_00081112 + (uint)DAT_ram_00081113 * 0x1e3;
  puVar2 = &DAT_ram_000810d0;
  do {
    uVar1 = *puVar4;
    puVar3 = puVar2 + 2;
    puVar4 = puVar4 + 0x17;
    *(undefined2 *)(puVar2 + 4) = uVar1;
    puVar2 = puVar3;
  } while (puVar3 != (undefined *)0x810fa);
  return;
}



/* ram:8002cd5e webhid_03_02 */

void webhid_03_02(void)

{
  undefined2 uVar1;
  int iVar2;
  undefined2 *puVar3;
  undefined2 *puVar4;
  
  gp = 0x80b00;
  if (3 < DAT_ram_00081112) {
    DAT_ram_000810d2 = 0xff;
    return;
  }
  DAT_ram_000810d2 = DAT_ram_00081112;
  if (5 < DAT_ram_00081113) {
    DAT_ram_000810d3 = 0xff;
    return;
  }
  DAT_ram_000810d3 = DAT_ram_00081113;
  puVar3 = &DAT_ram_00084edc +
           (uint)DAT_ram_00082b5d * 4 + (uint)DAT_ram_00081112 + (uint)DAT_ram_00081113 * 0x1e3;
  iVar2 = 4;
  do {
    uVar1 = *(undefined2 *)(&DAT_ram_00081110 + iVar2);
    puVar4 = (undefined2 *)(&DAT_ram_000810d0 + iVar2);
    iVar2 = iVar2 + 2;
    *puVar3 = uVar1;
    *puVar4 = uVar1;
    puVar3 = puVar3 + 0x17;
  } while (iVar2 != 0x2e);
  DAT_ram_0008d284 = DAT_ram_0008d284 | 4;
  return;
}



/* ram:8002cdee webhid_03_03 */

void webhid_03_03(void)

{
  gp = 0x80b00;
  if (3 < DAT_ram_00081112) {
    DAT_ram_000810d2 = 0xff;
    return;
  }
  DAT_ram_000810d2 = DAT_ram_00081112;
  if (5 < DAT_ram_00081113) {
    DAT_ram_000810d3 = 0xff;
    return;
  }
  DAT_ram_000810d3 = DAT_ram_00081113;
  if (0x14 < (byte)DAT_ram_00081114) {
    DAT_ram_000810d4._0_1_ = 0xff;
    return;
  }
  DAT_ram_000810d4._0_1_ = (byte)DAT_ram_00081114;
  DAT_ram_000810d4._1_1_ =
       (char)(&DAT_ram_00084edc)
             [(uint)DAT_ram_00081113 * 0x1e3 +
              (uint)(byte)DAT_ram_00081114 * 0x17 +
              (uint)DAT_ram_00082b5d * 4 + (uint)DAT_ram_00081112];
  DAT_ram_000810d4._2_1_ =
       (char)((ushort)(&DAT_ram_00084edc)
                      [(uint)DAT_ram_00081113 * 0x1e3 +
                       (uint)(byte)DAT_ram_00081114 * 0x17 +
                       (uint)DAT_ram_00082b5d * 4 + (uint)DAT_ram_00081112] >> 8);
  return;
}



/* ram:8002ce74 webhid_03_04 */

void webhid_03_04(void)

{
  uint uVar1;
  
  gp = 0x80b00;
  if (3 < DAT_ram_00081112) {
    DAT_ram_000810d2 = 0xff;
    return;
  }
  DAT_ram_000810d2 = DAT_ram_00081112;
  if (5 < DAT_ram_00081113) {
    DAT_ram_000810d3 = 0xff;
    return;
  }
  DAT_ram_000810d3 = DAT_ram_00081113;
  if (0x14 < (DAT_ram_00081114 & 0xff)) {
    DAT_ram_000810d4._0_1_ = 0xff;
    return;
  }
  DAT_ram_000810d4._0_1_ = (undefined1)DAT_ram_00081114;
  uVar1 = DAT_ram_00081114 >> 0x10;
  DAT_ram_000810d4._1_1_ = (undefined1)(DAT_ram_00081114 >> 8);
  (&DAT_ram_00084edc)
  [(uint)DAT_ram_00081113 * 0x1e3 +
   (DAT_ram_00081114 & 0xff) * 0x17 + (uint)DAT_ram_00082b5d * 4 + (uint)DAT_ram_00081112] =
       (short)(DAT_ram_00081114 >> 8);
  DAT_ram_000810d4._2_1_ = (char)uVar1;
  DAT_ram_0008d284 = DAT_ram_0008d284 | 4;
  return;
}



/* ram:8002cf12 webhid_03_05 */

void webhid_03_05(void)

{
  gp = 0x80b00;
  if (5 < DAT_ram_00081112) {
    DAT_ram_000810d2 = 0xff;
    return;
  }
  DAT_ram_000810d2 = DAT_ram_00081112;
  FUN_ram_80024c7a(&DAT_ram_000810d3,&DAT_ram_8003b524 + (uint)DAT_ram_00081112 * 0x2a,0x2a);
  return;
}



/* ram:8002cf4a webhid_03_06 */

void webhid_03_06(void)

{
  undefined2 *puVar1;
  
  gp = 0x80b00;
  if (5 < DAT_ram_00081113) {
    DAT_ram_000810d3 = 0xff;
    return;
  }
  DAT_ram_000810d3 = DAT_ram_00081113;
  if ((DAT_ram_00081112 >> 4 < 2) && ((DAT_ram_00081112 & 0xc) == 0)) {
    DAT_ram_000810d2 = DAT_ram_00081112;
    if (DAT_ram_00081112 >> 4 == 1) {
      puVar1 = &DAT_ram_8003b620;
    }
    else {
      puVar1 = &DAT_ram_8003ba10;
    }
    FUN_ram_80024c7a(&DAT_ram_000810d4,
                     puVar1 + (uint)DAT_ram_00081113 * 0x15 + (DAT_ram_00081112 & 0xf) * 0x7e,0x2a);
    return;
  }
  DAT_ram_000810d2 = 0xff;
  return;
}



/* ram:8002cfc6 webhid_04_01 */

void webhid_04_01(void)

{
  uint uVar1;
  uint uVar2;
  
  gp = 0x80b00;
  uVar1 = (uint)DAT_ram_00081112;
  if (5 < uVar1) {
    DAT_ram_000810d2 = 0xff;
    return;
  }
  uVar2 = (uint)DAT_ram_00081113;
  DAT_ram_000810d2 = DAT_ram_00081112;
  if (0x14 < uVar2) {
    DAT_ram_000810d3 = 0xff;
    return;
  }
  DAT_ram_000810d3 = DAT_ram_00081113;
  DAT_ram_000810e3 = 0;
  DAT_ram_000810d4._0_1_ = (&DAT_ram_00084eec)[uVar2 * 0x2e + uVar1 * 0x3c6];
  DAT_ram_000810d4._1_1_ = (undefined1)(&DAT_ram_00084eee)[uVar1 * 0x1e3 + uVar2 * 0x17];
  DAT_ram_000810d4._2_1_ =
       (undefined1)((ushort)(&DAT_ram_00084eee)[uVar1 * 0x1e3 + uVar2 * 0x17] >> 8);
  DAT_ram_000810d8._0_1_ = DAT_ram_000810d4._2_1_;
  DAT_ram_000810d4._3_1_ = DAT_ram_000810d4._1_1_;
  DAT_ram_000810d8._1_1_ = (char)(&DAT_ram_00084ef0)[uVar1 * 0x1e3 + uVar2 * 0x17];
  DAT_ram_000810d8._2_1_ = (char)((ushort)(&DAT_ram_00084ef0)[uVar1 * 0x1e3 + uVar2 * 0x17] >> 8);
  DAT_ram_000810d8._3_1_ = (char)(&DAT_ram_00084ef2)[uVar1 * 0x1e3 + uVar2 * 0x17];
  DAT_ram_000810dc = (char)((ushort)(&DAT_ram_00084ef2)[uVar1 * 0x1e3 + uVar2 * 0x17] >> 8);
  DAT_ram_000810dd = (char)(&DAT_ram_00084ef4)[uVar1 * 0x1e3 + uVar2 * 0x17];
  DAT_ram_000810de = (char)((ushort)(&DAT_ram_00084ef4)[uVar1 * 0x1e3 + uVar2 * 0x17] >> 8);
  DAT_ram_000810df = (char)(&DAT_ram_00084ef6)[uVar1 * 0x1e3 + uVar2 * 0x17];
  DAT_ram_000810e0 = (char)((ushort)(&DAT_ram_00084ef6)[uVar1 * 0x1e3 + uVar2 * 0x17] >> 8);
  DAT_ram_000810e1 = (char)(&DAT_ram_00084ef8)[uVar1 * 0x1e3 + uVar2 * 0x17];
  DAT_ram_000810e2 = (char)((ushort)(&DAT_ram_00084ef8)[uVar1 * 0x1e3 + uVar2 * 0x17] >> 8);
  DAT_ram_000810e4 = (&DAT_ram_00086588)[uVar2 * 10 + uVar1 * 0xd2];
  DAT_ram_000810e5 = (char)(&DAT_ram_00086580)[uVar1 * 0x69 + uVar2 * 5];
  DAT_ram_000810e6 = (char)((ushort)(&DAT_ram_00086580)[uVar1 * 0x69 + uVar2 * 5] >> 8);
  DAT_ram_000810e7 = (char)(&DAT_ram_00086582)[uVar1 * 0x69 + uVar2 * 5];
  DAT_ram_000810e8 = (char)((ushort)(&DAT_ram_00086582)[uVar1 * 0x69 + uVar2 * 5] >> 8);
  DAT_ram_000810e9 = (char)(&DAT_ram_00086584)[uVar1 * 0x69 + uVar2 * 5];
  DAT_ram_000810ea = (char)((ushort)(&DAT_ram_00086584)[uVar1 * 0x69 + uVar2 * 5] >> 8);
  return;
}



/* ram:8002d0d0 webhid_04_03 */

void webhid_04_03(void)

{
  byte bVar1;
  int iVar2;
  undefined *puVar3;
  ushort uVar4;
  undefined2 *puVar5;
  uint uVar6;
  undefined2 *puVar7;
  
  bVar1 = DAT_ram_00081112;
  gp = 0x80b00;
  if (3 < DAT_ram_00081112) {
    DAT_ram_000810d2 = 0xff;
    return;
  }
  uVar6 = (uint)DAT_ram_00081113;
  DAT_ram_000810d2 = DAT_ram_00081112;
  if (5 < uVar6) {
    DAT_ram_000810d3 = 0xff;
    return;
  }
  DAT_ram_000810d3 = DAT_ram_00081113;
  puVar3 = &DAT_ram_000810d0;
  puVar5 = &DAT_ram_00082b6c + uVar6 * 0x2f4;
  puVar7 = &DAT_ram_00086580 + uVar6 * 0x69;
  iVar2 = 0;
  do {
    if (bVar1 == 2) {
      uVar4 = 2;
      if (((&DAT_ram_00082b6c)[uVar6 * 0x2f4 + iVar2 * 0x24] & 8) == 0) {
        uVar4 = (ushort)*(byte *)(puVar7 + 4);
      }
    }
    else if (bVar1 == 3) {
      uVar4 = (ushort)*(byte *)((int)puVar5 + 9);
    }
    else if (bVar1 == 1) {
      uVar4 = puVar5[0xd];
    }
    else {
      uVar4 = (ushort)puVar5[0xc] >> 4;
    }
    *(ushort *)(puVar3 + 4) = uVar4;
    iVar2 = iVar2 + 1;
    puVar3 = puVar3 + 2;
    puVar5 = puVar5 + 0x24;
    puVar7 = puVar7 + 5;
  } while (iVar2 != 0x15);
  return;
}



/* ram:8002d458 webhid_01_00 */

void webhid_01_00(void)

{
  gp = 0x80b00;
  return;
}



/* ram:8002d45a webhid_01_03 */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void webhid_01_03(void)

{
  gp = 0x80b00;
  _DAT_ram_000810d2 = &sideleg;
  DAT_ram_000810d4._0_2_ = 1;
  return;
}



/* ram:8002d472 webhid_02_03 */

void webhid_02_03(void)

{
  gp = 0x80b00;
  FUN_ram_80024c0e();
  if (4 < DAT_ram_00081112) {
    gp = 0x80b00;
    DAT_ram_000810d2 = 0xff;
    return;
  }
  DAT_ram_000810d2 = DAT_ram_00081112;
  if (DAT_ram_00081112 == 3) {
    if (DAT_ram_00081113 < 4) {
      DAT_ram_000810d3 = DAT_ram_00081113;
      FUN_ram_80024c7a(&DAT_ram_000810d4,&DAT_ram_000829d0 + (uint)DAT_ram_00081113 * 0x20,0x20);
      gp = 0x80b00;
      return;
    }
  }
  else if (DAT_ram_00081112 == 4) {
    if (DAT_ram_00081113 < 4) {
      DAT_ram_000810d3 = DAT_ram_00081113;
      FUN_ram_80024c7a(&DAT_ram_000829d0 + (uint)DAT_ram_00081113 * 0x20,&DAT_ram_00081114,0x20);
      FUN_ram_80024c7a(&DAT_ram_000810d4,&DAT_ram_00081114,0x20);
      gp = 0x80b00;
      DAT_ram_0008d284 = DAT_ram_0008d284 | 8;
      return;
    }
  }
  else {
    if (DAT_ram_00081112 == 1) {
      gp = 0x80b00;
      DAT_ram_000810d3 = DAT_ram_00082b5c;
      return;
    }
    if (DAT_ram_00081112 != 2) {
      gp = 0x80b00;
      DAT_ram_000810d3 = 4;
      return;
    }
    if (DAT_ram_00081113 < 4) {
      if (DAT_ram_00082b5c == DAT_ram_00081113) {
        gp = 0x80b00;
        DAT_ram_000810d3 = DAT_ram_00082b5c;
        return;
      }
      DAT_ram_0008d284 = DAT_ram_0008d284 | 0x88;
      if (DAT_ram_00081113 == 2) {
        gp = 0x80b00;
        DAT_ram_000810d3 = DAT_ram_00081113;
        DAT_ram_00082b5c = DAT_ram_00081113;
        DAT_ram_0008d278 = DAT_ram_0008d278 | 0x20;
        return;
      }
      if (DAT_ram_00081113 == 3) {
        gp = 0x80b00;
        DAT_ram_000810d3 = DAT_ram_00081113;
        DAT_ram_00082b5c = DAT_ram_00081113;
        DAT_ram_0008d278 = DAT_ram_0008d278 | 0x40;
        return;
      }
      if (DAT_ram_00081113 != 1) {
        gp = 0x80b00;
        DAT_ram_000810d3 = DAT_ram_00081113;
        DAT_ram_00082b5c = DAT_ram_00081113;
        DAT_ram_0008d278 = DAT_ram_0008d278 | 8;
        return;
      }
      gp = 0x80b00;
      DAT_ram_000810d3 = DAT_ram_00081113;
      DAT_ram_00082b5c = DAT_ram_00081113;
      DAT_ram_0008d278 = DAT_ram_0008d278 | 0x10;
      return;
    }
  }
  DAT_ram_000810d3 = 0xff;
  DAT_ram_000810d2 = DAT_ram_00081112;
  return;
}



/* ram:8002d83c webhid_01_02 */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void webhid_01_02(void)

{
  undefined4 *puVar1;
  int iVar2;
  int iVar3;
  undefined4 uStack_44;
  undefined4 uStack_40;
  undefined1 auStack_3c [7];
  undefined1 auStack_35 [5];
  undefined4 local_30 [12];
  
  gp = 0x80b00;
  FUN_ram_80024bf4();
  DAT_ram_000810d4 = 0xa003000;
  _DAT_ram_000810d2 = 1;
  DAT_ram_000810d8 = 0x80000;
  _DAT_ram_000810dc = 1;
  DAT_ram_000810e0 = 0;
  FUN_ram_8002ea9c(&DAT_ram_000810e1);
  FUN_ram_80024c7a(local_30,&PTR_LAB_ram_80038d70_ram_800385ac,0x30);
  FUN_ram_80024c7a(auStack_3c,"Sep  1 2026",0xc);
  uStack_44 = 0x343a3031;
  uStack_40 = 0x33323a32;
  puVar1 = local_30;
  iVar3 = 1;
  do {
    iVar2 = FUN_ram_8003720e(auStack_3c,*puVar1,3);
    if (iVar2 == 0) {
      DAT_ram_000810f1 = (char)(iVar3 / 10) + '0';
      DAT_ram_000810f2 = (char)(iVar3 % 10) + '0';
    }
    iVar3 = iVar3 + 1;
    puVar1 = puVar1 + 1;
  } while (iVar3 != 0xd);
  FUN_ram_80024c7a(&DAT_ram_000810ed,auStack_35,4);
  DAT_ram_000810f3 = 0x30;
  DAT_ram_000810f4 = 0x31;
  FUN_ram_80024c7a(&DAT_ram_000810f5,&uStack_44,8);
  return;
}



/* ram:8002d904 webhid_04_02 */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void webhid_04_02(void)

{
  undefined1 uVar1;
  byte bVar2;
  byte bVar3;
  uint uVar4;
  uint uVar5;
  uint uVar6;
  uint uVar7;
  undefined4 uVar8;
  uint uVar9;
  uint uVar10;
  uint uVar11;
  uint uVar12;
  undefined4 uVar13;
  undefined4 uVar14;
  uint uVar15;
  uint uVar16;
  uint uVar17;
  uint uVar18;
  uint uVar19;
  undefined8 uVar20;
  
  gp = 0x80b00;
  FUN_ram_80024bde();
  DAT_ram_000810d2 = DAT_ram_00081112;
  uVar18 = (uint)DAT_ram_00081112;
  if (uVar18 < 6) {
    DAT_ram_000810d3 = DAT_ram_00081113;
    uVar12 = (uint)DAT_ram_00081113;
    if (uVar12 < 0x15) {
      uVar1 = (undefined1)DAT_ram_00081114;
      if ((DAT_ram_00081114 & 0xff) < 3) {
        DAT_ram_000810d4._0_1_ = (undefined1)DAT_ram_00081114;
        if ((uint)(byte)(&DAT_ram_00084eec)[uVar12 * 0x2e + uVar18 * 0x3c6] !=
            (DAT_ram_00081114 & 0xff)) {
          (&DAT_ram_00082b6c)[uVar18 * 0x2f4 + uVar12 * 0x24] =
               (&DAT_ram_00082b6c)[uVar18 * 0x2f4 + uVar12 * 0x24] & 0xfffb;
        }
        (&DAT_ram_00084eec)[uVar12 * 0x2e + uVar18 * 0x3c6] = uVar1;
        uVar7 = DAT_ram_00081114;
        uVar1 = (undefined1)(DAT_ram_00081114 >> 0x10);
        (&DAT_ram_00084eee)[uVar18 * 0x1e3 + uVar12 * 0x17] = (short)(DAT_ram_00081114 >> 8);
        uVar8 = DAT_ram_00081118;
        uVar4 = (uint)DAT_ram_00081118 >> 0x10;
        (&DAT_ram_00084ef0)[uVar18 * 0x1e3 + uVar12 * 0x17] = (short)((uint)DAT_ram_00081118 >> 8);
        uVar9 = _DAT_ram_0008111c;
        bVar2 = (byte)((uint)uVar8 >> 0x18);
        uVar5 = _DAT_ram_0008111c >> 0x10;
        (&DAT_ram_00084ef2)[uVar18 * 0x1e3 + uVar12 * 0x17] =
             (ushort)((_DAT_ram_0008111c & 0xff) << 8) | (ushort)bVar2;
        (&DAT_ram_00084ef4)[uVar18 * 0x1e3 + uVar12 * 0x17] = (short)(uVar9 >> 8);
        uVar10 = _DAT_ram_00081120;
        bVar3 = (byte)(uVar9 >> 0x18);
        uVar6 = _DAT_ram_00081120 >> 0x10;
        (&DAT_ram_00084ef6)[uVar18 * 0x1e3 + uVar12 * 0x17] =
             (ushort)((_DAT_ram_00081120 & 0xff) << 8) | (ushort)bVar3;
        (&DAT_ram_00084ef8)[uVar18 * 0x1e3 + uVar12 * 0x17] = (short)(uVar10 >> 8);
        uVar11 = DAT_ram_00081128;
        uVar17 = DAT_ram_0008d284 | 4;
        uVar15 = DAT_ram_00081124 >> 8 & 0xffff;
        if (0xfff < uVar15) {
          uVar16 = (DAT_ram_00081128 & 0xff) << 8 | DAT_ram_00081124 >> 0x18;
          if (((uVar16 - 1000 & 0xffff) < 0xfa1) &&
             (uVar19 = DAT_ram_00081128 >> 8 & 0xffff, 0xfff < uVar19)) {
            if (uVar15 != (ushort)(&DAT_ram_00086580)[uVar18 * 0x69 + uVar12 * 5]) {
              (&DAT_ram_00086580)[uVar18 * 0x69 + uVar12 * 5] = (ushort)(DAT_ram_00081124 >> 8);
              (&DAT_ram_00086588)[uVar12 * 10 + uVar18 * 0xd2] = 0;
              uVar17 = DAT_ram_0008d284 | 0x14;
            }
            DAT_ram_0008d284 = uVar17;
            if ((ushort)(&DAT_ram_00086582)[uVar18 * 0x69 + uVar12 * 5] != uVar16) {
              (&DAT_ram_00086582)[uVar18 * 0x69 + uVar12 * 5] = (short)uVar16;
              DAT_ram_0008d284 = DAT_ram_0008d284 | 0x10;
            }
            uVar17 = DAT_ram_0008d284;
            if ((ushort)(&DAT_ram_00086584)[uVar18 * 0x69 + uVar12 * 5] != uVar19) {
              (&DAT_ram_00086584)[uVar18 * 0x69 + uVar12 * 5] = (short)(uVar11 >> 8);
              DAT_ram_0008d284 = DAT_ram_0008d284 | 0x10;
              uVar13 = FUN_ram_80024998(uVar19);
              uVar14 = FUN_ram_800248e2(uVar19 + 0xffff);
              FUN_ram_80023f10(uVar13,uVar14);
              FUN_ram_80024a32();
              uVar20 = FUN_ram_8003595e();
              FUN_ram_80023434(DAT_ram_8003c7a0,DAT_ram_8003c7a4,(int)uVar20,
                               (int)((ulonglong)uVar20 >> 0x20));
              uVar13 = FUN_ram_80024ac8();
              (&DAT_ram_00082b70)[uVar18 * 0x17a + uVar12 * 0x12] = uVar13;
              uVar17 = DAT_ram_0008d284;
            }
          }
        }
        DAT_ram_0008d284 = uVar17;
        DAT_ram_000810d4._1_1_ = (undefined1)(uVar7 >> 8);
        DAT_ram_000810d8._1_1_ = (undefined1)((uint)uVar8 >> 8);
        DAT_ram_000810dd = (undefined1)(uVar9 >> 8);
        DAT_ram_000810e1 = (undefined1)(uVar10 >> 8);
        DAT_ram_000810dc = (undefined1)uVar9;
        DAT_ram_000810e0 = (undefined1)uVar10;
        DAT_ram_000810e4 = (&DAT_ram_00086588)[uVar12 * 10 + uVar18 * 0xd2];
        DAT_ram_000810e5 = (undefined1)(&DAT_ram_00086580)[uVar18 * 0x69 + uVar12 * 5];
        DAT_ram_000810e6 =
             (undefined1)((ushort)(&DAT_ram_00086580)[uVar18 * 0x69 + uVar12 * 5] >> 8);
        DAT_ram_000810e7 = (undefined1)(&DAT_ram_00086582)[uVar18 * 0x69 + uVar12 * 5];
        DAT_ram_000810e9 = (undefined1)(&DAT_ram_00086584)[uVar18 * 0x69 + uVar12 * 5];
        DAT_ram_000810e8 =
             (undefined1)((ushort)(&DAT_ram_00086582)[uVar18 * 0x69 + uVar12 * 5] >> 8);
        DAT_ram_000810ea =
             (undefined1)((ushort)(&DAT_ram_00086584)[uVar18 * 0x69 + uVar12 * 5] >> 8);
        DAT_ram_000810d4._2_1_ = uVar1;
        DAT_ram_000810d4._3_1_ = DAT_ram_000810d4._1_1_;
        DAT_ram_000810d8._0_1_ = uVar1;
        DAT_ram_000810d8._2_1_ = (char)uVar4;
        DAT_ram_000810d8._3_1_ = bVar2;
        DAT_ram_000810de = (char)uVar5;
        DAT_ram_000810df = bVar3;
        DAT_ram_000810e2 = (char)uVar6;
      }
      else {
        DAT_ram_000810d4._0_1_ = 0xff;
      }
    }
    else {
      DAT_ram_000810d3 = 0xff;
    }
  }
  else {
    DAT_ram_000810d2 = 0xff;
  }
  FUN_ram_80024c1a();
  return;
}



/* ram:8002de26 FUN_ram_8002de26 */

void FUN_ram_8002de26(void)

{
  gp = 0x80b00;
  return;
}



/* ram:8002de28 webhid_02_01 */

void webhid_02_01(void)

{
  gp = 0x80b00;
  FUN_ram_80024c0e();
  if (DAT_ram_00081112 == '\0') {
    DAT_ram_000810d2 = 0;
    if (DAT_ram_00081113 == '\0') {
      DAT_ram_000810d3 = 0;
      FUN_ram_8002c170(0);
      if (DAT_ram_00082b5d == '\0') {
        DAT_ram_0008493c = DAT_ram_0008493c & 0xffef;
      }
      DAT_ram_0008d278 = DAT_ram_0008d278 | 1;
      FUN_ram_8002de26(DAT_ram_00081113);
    }
    else {
      DAT_ram_000810d3 = 0xff;
    }
  }
  else {
    DAT_ram_000810d2 = 0xff;
  }
  return;
}



/* ram:8002de9a FUN_ram_8002de9a */

undefined4 FUN_ram_8002de9a(undefined4 param_1,undefined4 param_2,undefined4 param_3)

{
  gp = 0x80b00;
  return param_3;
}



/* ram:8002e1f8 webhid_0a_01 */

undefined8 webhid_0a_01(void)

{
  gp = 0x80b00;
  return 0x810d200081112;
}



/* ram:8002e206 webhid_0a_02 */

undefined1 * webhid_0a_02(void)

{
  gp = 0x80b00;
  return &DAT_ram_00081112;
}



/* ram:8002e210 webhid_0a_03 */

undefined8 webhid_0a_03(void)

{
  gp = 0x80b00;
  return 0x810d200081112;
}



/* ram:8002e21e webhid_0a_04 */

undefined8 webhid_0a_04(void)

{
  gp = 0x80b00;
  return 0x810d200081112;
}



/* ram:8002e22c webhid_0a_05 */

undefined8 webhid_0a_05(void)

{
  gp = 0x80b00;
  return 0x810d200081112;
}



/* ram:8002e23a webhid_0a_06 */

undefined8 webhid_0a_06(void)

{
  gp = 0x80b00;
  return 0x810d200081112;
}



/* ram:8002e248 webhid_0a_07 */

undefined8 webhid_0a_07(void)

{
  gp = 0x80b00;
  return 0x810d200081112;
}



/* ram:8002e256 webhid_0a_08 */

undefined8 webhid_0a_08(void)

{
  gp = 0x80b00;
  return 0x810d200081112;
}



/* ram:8002e264 webhid_0a_09 */

undefined8 webhid_0a_09(void)

{
  gp = 0x80b00;
  return 0x810d200081112;
}



/* ram:8002e2ac FUN_ram_8002e2ac */

void FUN_ram_8002e2ac(void)

{
  undefined4 uVar1;
  
  gp = 0x80b00;
  uVar1 = FUN_ram_80024c0e();
  FUN_ram_8003375c(&DAT_ram_0008d268,uVar1);
  DAT_ram_0008d278 = DAT_ram_0008d278 | 0x200;
  return;
}



/* ram:8002e2d2 FUN_ram_8002e2d2 */

void FUN_ram_8002e2d2(undefined4 param_1)

{
  gp = 0x80b00;
  FUN_ram_8003375c(&DAT_ram_0008d260,param_1);
  return;
}



/* ram:8002e2e0 FUN_ram_8002e2e0 */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void FUN_ram_8002e2e0(void)

{
  int iVar1;
  
  FUN_ram_80024c0e();
  FUN_ram_8002e2d2(&DAT_ram_000810d0);
  while (iVar1 = FUN_ram_800337fc(&DAT_ram_0008d260), iVar1 != 0) {
    FUN_ram_800337a4(&DAT_ram_0008d260,&DAT_ram_00081090);
    thunk_FUN_ram_8002f964(&DAT_ram_00081090,0x40);
    FUN_ram_800339cc(2000);
  }
  do {
                    /* WARNING: Do nothing block with infinite loop */
  } while( true );
}



/* ram:8002e334 webhid_02_0f */

void webhid_02_0f(void)

{
  gp = 0x80b00;
  if (1 < DAT_ram_00081112) {
    DAT_ram_000810d2 = 0xff;
    return;
  }
  DAT_ram_000810d2 = DAT_ram_00081112;
  if (DAT_ram_00081112 != 0) {
    FUN_ram_8002e2e0();
  }
  return;
}



/* ram:8002e356 webhid_02_05 */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void webhid_02_05(void)

{
  int iVar1;
  
  gp = 0x80b00;
  FUN_ram_80024c0e();
  DAT_ram_000810d2 = DAT_ram_00081112;
  if (DAT_ram_00081112 < 3) {
    DAT_ram_000810d3 = DAT_ram_00082b5e;
    if (DAT_ram_00081112 != 1) {
      if (DAT_ram_00081112 == 2) {
        if (DAT_ram_00081113 < 7) {
          DAT_ram_000810d3 = DAT_ram_00081113;
          if (DAT_ram_00081113 != DAT_ram_00082b5e) {
            DAT_ram_00082b5e = DAT_ram_00081113;
            FUN_ram_8002be48();
            FUN_ram_8002e2d2(&DAT_ram_000810d0);
            while (iVar1 = FUN_ram_800337fc(&DAT_ram_0008d260), iVar1 != 0) {
              FUN_ram_800337a4(&DAT_ram_0008d260,&DAT_ram_00081090);
              thunk_FUN_ram_8002f964(&DAT_ram_00081090,0x40);
              FUN_ram_800339cc(2000);
            }
            do {
                    /* WARNING: Do nothing block with infinite loop */
            } while( true );
          }
        }
        else {
          DAT_ram_000810d3 = 0xff;
        }
      }
      else {
        DAT_ram_000810d3 = 6;
        DAT_ram_000810d4 = 0x3020100;
        DAT_ram_000810d8._0_2_ = 0x504;
      }
    }
  }
  else {
    DAT_ram_000810d2 = 0xff;
  }
  return;
}



/* ram:8002e428 webhid_08_05 */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void webhid_08_05(void)

{
  int iVar1;
  undefined4 uStack_14;
  uint uStack_10;
  undefined2 uStack_c;
  undefined2 uStack_a;
  undefined2 uStack_8;
  undefined2 uStack_6;
  uint uStack_4;
  
  FUN_ram_80024c0e();
  uStack_14 = 0xbeaf5aa5;
  uStack_10 = DAT_ram_00081114 << 0x10 | (uint)_DAT_ram_00081112;
  uStack_c = DAT_ram_00081114._2_2_;
  uStack_a = (undefined2)DAT_ram_00081118;
  uStack_8 = DAT_ram_00081118._2_2_;
  uStack_6 = _DAT_ram_0008111c;
  uStack_4 = _DAT_ram_00081120 << 0x10 | _DAT_ram_0008111c >> 0x10;
  FUN_ram_8002c27a(&uStack_14);
  DAT_ram_000810d4._0_2_ = (undefined2)DAT_ram_00081114;
  DAT_ram_000810d8 = DAT_ram_00081118;
  _DAT_ram_000810d2 = _DAT_ram_00081112;
  DAT_ram_000810d4._2_2_ = DAT_ram_00081114._2_2_;
  _DAT_ram_000810dc = _DAT_ram_0008111c;
  _DAT_ram_000810e0 = _DAT_ram_00081120;
  FUN_ram_8002e2d2(&DAT_ram_000810d0);
  while (iVar1 = FUN_ram_800337fc(&DAT_ram_0008d260), iVar1 != 0) {
    FUN_ram_800337a4(&DAT_ram_0008d260,&DAT_ram_00081090);
    thunk_FUN_ram_8002f964(&DAT_ram_00081090,0x40);
    FUN_ram_800339cc(2000);
  }
  do {
                    /* WARNING: Do nothing block with infinite loop */
  } while( true );
}



/* ram:8002e504 webhid_08_01 */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void webhid_08_01(void)

{
  int iVar1;
  
  FUN_ram_80024c0e();
  FUN_ram_8002e2d2(&DAT_ram_000810d0);
  while (iVar1 = FUN_ram_800337fc(&DAT_ram_0008d260), iVar1 != 0) {
    FUN_ram_800337a4(&DAT_ram_0008d260,&DAT_ram_00081090);
    thunk_FUN_ram_8002f964(&DAT_ram_00081090,0x40);
    FUN_ram_800339cc(2000);
  }
  mstatus = mstatus & 0xfffffff7;
  DAT_ram_0008d27c = DAT_ram_0008d27c | 0x1000;
  FUN_ram_8002c1ee();
  FUN_ram_8002c24c();
  do {
                    /* WARNING: Do nothing block with infinite loop */
  } while( true );
}



/* ram:8002e664 FUN_ram_8002e664 */

void FUN_ram_8002e664(void)

{
  undefined4 local_40;
  undefined1 auStack_3c [60];
  
  gp = 0x80b00;
  FUN_ram_80024c0e();
  local_40 = 0x10302;
  FUN_ram_80024cb6(auStack_3c,0,0x3c);
  FUN_ram_8002e2ac(&local_40);
  return;
}



/* ram:8002e7d4 FUN_ram_8002e7d4 */

void FUN_ram_8002e7d4(void)

{
  gp = 0x80b00;
  return;
}



/* ram:8002e7d6 FUN_ram_8002e7d6 */

void FUN_ram_8002e7d6(void)

{
  gp = 0x80b00;
  return;
}



/* ram:8002ea9c FUN_ram_8002ea9c */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void FUN_ram_8002ea9c(void)

{
  undefined4 *puVar1;
  undefined1 *puVar2;
  undefined4 uVar3;
  undefined1 *puVar4;
  undefined1 *puVar5;
  int iVar6;
  int iVar7;
  undefined4 *puVar8;
  undefined4 local_10 [4];
  
  gp = 0x80b00;
  puVar2 = (undefined1 *)FUN_ram_80024bf4();
  puVar1 = local_10;
  iVar6 = 8;
  puVar8 = local_10;
  do {
    iVar7 = iVar6 + 1;
    uVar3 = (**(code **)(_DAT_ram_2001ff0c + 0xc))(iVar6);
    *puVar8 = uVar3;
    iVar6 = iVar7;
    puVar8 = puVar8 + 1;
  } while (iVar7 != 0xc);
  puVar4 = puVar2;
  do {
    uVar3 = *puVar1;
    puVar5 = puVar4 + 4;
    puVar1 = puVar1 + 1;
    *puVar4 = (char)uVar3;
    puVar4[1] = (char)((uint)uVar3 >> 8);
    puVar4[2] = (char)((uint)uVar3 >> 0x10);
    puVar4[3] = (char)((uint)uVar3 >> 0x18);
    puVar4 = puVar5;
  } while (puVar5 != puVar2 + 0xc);
  return;
}



/* ram:8002eb02 FUN_ram_8002eb02 */

void FUN_ram_8002eb02(void)

{
  uint uVar1;
  
  gp = 0x80b00;
  uVar1 = FUN_ram_80024c0e();
  mstatus = mstatus & 0xfffffff7;
  FUN_ram_80033a46();
  FUN_ram_80033a68();
  FUN_ram_80033a80();
  FUN_ram_00000fe2(uVar1 & 0xfffff,0x1000);
  FUN_ram_80033a2e();
  FUN_ram_80033a56();
  mstatus = mstatus | 8;
  return;
}



/* ram:8002eb44 FUN_ram_8002eb44 */

void FUN_ram_8002eb44(uint param_1,undefined4 param_2)

{
  gp = 0x80b00;
  (*(code *)0xf6c)(param_2,param_1 & 0xfffff);
  return;
}



/* ram:8002eb56 FUN_ram_8002eb56 */

void FUN_ram_8002eb56(void)

{
  int extraout_a2;
  undefined8 uVar1;
  
  gp = 0x80b00;
  uVar1 = FUN_ram_80024c0e();
  mstatus = mstatus & 0xfffffff7;
  FUN_ram_80033a46();
  FUN_ram_80033a68();
  FUN_ram_80033a80();
  FUN_ram_00000f98((int)((ulonglong)uVar1 >> 0x20),(uint)uVar1 & 0xfffff,extraout_a2 << 2);
  FUN_ram_80033a2e();
  FUN_ram_80033a56();
  mstatus = mstatus | 8;
  return;
}



/* ram:8002f65c thunk_FUN_ram_80034882 */

undefined4 thunk_FUN_ram_80034882(int param_1,undefined4 param_2)

{
  int iVar1;
  
  gp = 0x80b00;
  iVar1 = 0;
  while ((*(uint *)(param_1 + 0x34) & 0x20) == 0) {
    if (iVar1 == 0x1389) {
      gp = 0x80b00;
      return 3;
    }
    iVar1 = iVar1 + 1;
  }
  if (iVar1 == 0x1389) {
    return 3;
  }
  *(undefined4 *)(param_1 + 0x20) = param_2;
  return 0;
}



/* ram:8002f964 FUN_ram_8002f964 */

undefined4 FUN_ram_8002f964(void)

{
  undefined4 uVar1;
  
  gp = 0x80b00;
  if (DAT_ram_0008057c == '\x03') {
    uVar1 = FUN_ram_80024c0e();
    FUN_ram_800300de(0,0x83,uVar1,0x40);
    return 1;
  }
  return 0;
}



/* ram:8002f9e6 FUN_ram_8002f9e6 */

void FUN_ram_8002f9e6(void)

{
  undefined4 *in_a4;
  undefined4 *in_a5;
  
  gp = 0x80b00;
  *(undefined1 *)*in_a4 = 0;
  *in_a5 = 1;
  return;
}



/* ram:8002f9f2 FUN_ram_8002f9f2 */

undefined4 FUN_ram_8002f9f2(void)

{
  gp = 0x80b00;
  return 0;
}



/* ram:8002f9f6 FUN_ram_8002f9f6 */

undefined4 FUN_ram_8002f9f6(void)

{
  gp = 0x80b00;
  return 0;
}



/* ram:8002f9fa FUN_ram_8002f9fa */

void FUN_ram_8002f9fa(void)

{
  gp = 0x80b00;
  return;
}



/* ram:8002f9fc FUN_ram_8002f9fc */

void FUN_ram_8002f9fc(void)

{
  gp = 0x80b00;
  return;
}



/* ram:8002f9fe FUN_ram_8002f9fe */

void FUN_ram_8002f9fe(void)

{
  gp = 0x80b00;
  return;
}



/* ram:8002fbfa FUN_ram_8002fbfa */

undefined4 FUN_ram_8002fbfa(void)

{
  ushort uVar1;
  uint *puVar2;
  char *pcVar3;
  undefined8 uVar4;
  
  gp = 0x80b00;
  uVar4 = FUN_ram_80024c0e();
  pcVar3 = (char *)((ulonglong)uVar4 >> 0x20);
  puVar2 = (uint *)FUN_ram_80024cb6(((undefined4 *)uVar4)[1] +
                                    (((byte)pcVar3[1] & 0xf) * 2 + (uint)((byte)pcVar3[1] >> 7)) *
                                    0x40,0,0x40);
  *puVar2 = *puVar2 | 0x20000000;
  uVar1 = *(ushort *)(pcVar3 + 2);
  *puVar2 = *puVar2 & 0xf800ffff | (uVar1 & 0x7ff) << 0x10;
  puVar2[2] = 1;
  if (*pcVar3 == '\x01') {
    *puVar2 = ((uVar1 >> 0xb) + 1) * 0x40000000 | *puVar2 & 0x3fffffff;
  }
  FUN_ram_80034bea(*(undefined4 *)uVar4,pcVar3);
  return 1;
}



/* ram:8002fc6e FUN_ram_8002fc6e */

void FUN_ram_8002fc6e(void)

{
  int iVar1;
  uint uVar2;
  int iVar3;
  int *piVar4;
  undefined4 uVar5;
  int extraout_a2;
  int iVar6;
  uint extraout_a3;
  int iVar7;
  int iVar8;
  int iVar9;
  int *piVar10;
  int *piVar11;
  int iVar12;
  uint uVar13;
  uint uVar14;
  int iVar15;
  int *piVar16;
  int *piVar17;
  int iVar18;
  ulonglong uVar19;
  
  gp = 0x80b00;
  uVar19 = FUN_ram_80024bde();
  uVar14 = (uint)(uVar19 >> 0x20);
  piVar4 = (int *)uVar19;
  if ((uVar19 & 0xf00000000) == 0) {
    do {
    } while ((*(uint *)(*piVar4 + 0x1ac) & 1) != 0);
  }
  uVar5 = 0;
  if ((extraout_a3 + 0x3fff >> 0xe & 0xff) < 9) {
    iVar15 = piVar4[1];
    iVar9 = (uVar14 & 0xf) * 2 + (uVar14 >> 7);
    uVar13 = 0;
    uVar14 = extraout_a3;
    piVar10 = (int *)0x0;
    iVar12 = extraout_a2;
    piVar16 = (int *)0x0;
    do {
      iVar1 = uVar13 + iVar9 * 8;
      iVar3 = piVar4[1];
      iVar18 = iVar1 + 0x40;
      piVar11 = (int *)(iVar18 * 0x20 + iVar3);
      uVar13 = uVar13 + 1 & 0xff;
      if (uVar14 < 0x4001) {
        uVar2 = 0;
      }
      else {
        uVar2 = uVar14 - 0x4000;
        uVar14 = 0x4000;
      }
      FUN_ram_80024cb6(piVar11 + 1,0,0x1c);
      iVar7 = iVar1 * 0x20 + iVar3;
      *(undefined4 *)(iVar7 + 0x800) = 1;
      iVar6 = iVar18 * 0x20 + iVar3;
      *(uint *)(iVar6 + 4) = *(uint *)(iVar6 + 4) | 0x80;
      *(short *)(iVar7 + 0x81c) = (short)uVar14;
      *(uint *)(iVar6 + 4) = *(uint *)(iVar6 + 4) & 0x8000ffff | (uVar14 & 0x7fff) << 0x10;
      if (iVar12 != 0) {
        *(int *)(iVar7 + 0x808) = iVar12;
        iVar6 = 0;
        do {
          iVar7 = iVar6 + iVar1 * 8;
          iVar6 = iVar6 + 1;
          iVar8 = (iVar1 * 8 + iVar6) * 4 + iVar3;
          *(uint *)(iVar8 + 0x808) =
               (*(uint *)((iVar7 + 0x200) * 4 + iVar3 + 8) & 0xfffff000) + 0x1000 |
               *(uint *)(iVar8 + 0x808);
        } while (iVar6 != 4);
      }
      if (uVar2 == 0) {
        iVar3 = iVar3 + iVar18 * 0x20;
        *(uint *)(iVar3 + 4) = *(uint *)(iVar3 + 4) | 0x8000;
      }
      iVar12 = iVar12 + uVar14;
      piVar17 = piVar11;
      if (piVar10 != (int *)0x0) {
        *piVar10 = (int)piVar11;
        piVar17 = piVar16;
      }
      uVar14 = uVar2;
      piVar10 = piVar11;
      piVar16 = piVar17;
    } while (uVar2 != 0);
    iVar12 = *piVar4;
    *(int **)(iVar15 + iVar9 * 0x40 + 8) = piVar17;
    FUN_ram_80034c20(iVar12,iVar9);
    uVar5 = 1;
  }
  FUN_ram_80024c1a(uVar5);
  return;
}



/* ram:8002feb0 FUN_ram_8002feb0 */

void FUN_ram_8002feb0(int param_1)

{
  gp = 0x80b00;
  *(uint *)(**(int **)(&DAT_ram_00087690 + param_1 * 0x288) + 0x184) =
       *(uint *)(**(int **)(&DAT_ram_00087690 + param_1 * 0x288) + 0x184) | 0x1000000;
  return;
}



/* ram:8002fed6 FUN_ram_8002fed6 */

undefined4 FUN_ram_8002fed6(int param_1,int param_2)

{
  gp = 0x80b00;
  *(uint *)(**(int **)(&DAT_ram_00087690 + param_1 * 0x288) + 0x154) = param_2 << 0x19 | 0x1000000;
  return 0;
}



/* ram:8002ff3a FUN_ram_8002ff3a */

undefined4 FUN_ram_8002ff3a(int param_1)

{
  uint uVar1;
  undefined4 uVar2;
  
  gp = 0x80b00;
  uVar1 = *(uint *)(**(int **)(&DAT_ram_00087690 + param_1 * 0x288) + 0x184) >> 0x1a & 3;
  if (uVar1 == 0) {
    return 2;
  }
  uVar2 = 1;
  if (uVar1 != 1) {
    if (uVar1 != 2) {
      return 0;
    }
    uVar2 = 3;
  }
  return uVar2;
}



/* ram:8002ff72 FUN_ram_8002ff72 */

undefined4 FUN_ram_8002ff72(void)

{
  uint uVar1;
  int iVar2;
  int iVar3;
  undefined8 uVar4;
  byte bStack_4;
  byte bStack_3;
  undefined2 uStack_2;
  
  gp = 0x80b00;
  uVar4 = FUN_ram_80024bf4();
  iVar2 = (int)((ulonglong)uVar4 >> 0x20);
  iVar3 = (int)uVar4 * 0x288;
  bStack_3 = *(byte *)(iVar2 + 2);
  uVar1 = (uint)bStack_3;
  bStack_4 = *(byte *)(iVar2 + 3) & 3;
  uStack_2 = *(undefined2 *)(iVar2 + 4);
  FUN_ram_8002fbfa(*(undefined4 *)(&DAT_ram_00087690 + iVar3),&bStack_4);
  if (*(char *)(iVar2 + 2) < '\0') {
    iVar3 = (uVar1 & 0x7f) * 0x14 + iVar3;
    *(ushort *)(&DAT_ram_00087698 + iVar3) = *(ushort *)(iVar2 + 4) & 0x7ff;
    (&DAT_ram_0008769a)[iVar3] = *(byte *)(iVar2 + 3) & 3;
    (&DAT_ram_0008769c)[iVar3] = 1;
  }
  else {
    iVar3 = (uVar1 & 0x7f) * 0x14 + iVar3;
    *(ushort *)(&DAT_ram_000877d8 + iVar3) = *(ushort *)(iVar2 + 4) & 0x7ff;
    (&DAT_ram_000877da)[iVar3] = *(byte *)(iVar2 + 3) & 3;
    (&DAT_ram_000877dc)[iVar3] = 1;
  }
  return 0;
}



/* ram:800300de FUN_ram_800300de */

undefined4 FUN_ram_800300de(int param_1,uint param_2,int param_3,int param_4)

{
  undefined4 uVar1;
  undefined4 extraout_a2;
  undefined4 extraout_a3;
  int extraout_a5;
  undefined4 extraout_a7;
  
  gp = 0x80b00;
  if ((param_3 != 0) || (uVar1 = 0xffffffff, param_4 == 0)) {
    uVar1 = 0xfffffffe;
    if ((&DAT_ram_0008769c)[(param_2 & 0x7f) * 0x14 + param_1 * 0x288] != '\0') {
      FUN_ram_80024c0e(0xfffffffe);
      *(undefined4 *)(extraout_a5 + 0x10) = extraout_a2;
      *(undefined4 *)(extraout_a5 + 0x14) = extraout_a3;
      *(undefined4 *)(extraout_a5 + 0x18) = 0;
      FUN_ram_8002fc6e(extraout_a7);
      return 0;
    }
  }
  return uVar1;
}



/* ram:80030138 FUN_ram_80030138 */

undefined4 FUN_ram_80030138(int param_1,uint param_2,int param_3,int param_4)

{
  undefined4 uVar1;
  undefined4 extraout_a2;
  undefined4 extraout_a3;
  int extraout_a5;
  undefined4 extraout_a7;
  
  gp = 0x80b00;
  if ((param_3 != 0) || (uVar1 = 0xffffffff, param_4 == 0)) {
    uVar1 = 0xfffffffe;
    if ((&DAT_ram_000877dc)[(param_2 & 0x7f) * 0x14 + param_1 * 0x288] != '\0') {
      FUN_ram_80024c0e(0xfffffffe);
      *(undefined4 *)(extraout_a5 + 0x150) = extraout_a2;
      *(undefined4 *)(extraout_a5 + 0x154) = extraout_a3;
      *(undefined4 *)(extraout_a5 + 0x158) = 0;
      FUN_ram_8002fc6e(extraout_a7);
      return 0;
    }
  }
  return uVar1;
}



/* ram:8003039e FUN_ram_8003039e */

void FUN_ram_8003039e(void)

{
  uint uVar1;
  int iVar2;
  undefined4 uVar3;
  int extraout_a2;
  int iVar4;
  undefined8 uVar5;
  
  gp = 0x80b00;
  uVar5 = FUN_ram_80024bf4();
  uVar3 = (undefined4)((ulonglong)uVar5 >> 0x20);
  iVar2 = (int)uVar5;
  for (uVar1 = 0; uVar1 < (byte)(&DAT_ram_00090a74)[iVar2 * 0x3fc]; uVar1 = uVar1 + 1 & 0xff) {
    iVar4 = *(int *)(&DAT_ram_00090804 + (iVar2 * 0xff + uVar1 + 0x88) * 4);
    if (extraout_a2 == 0) {
      if ((iVar4 != 0) && (*(code **)(iVar4 + 0xc) != (code *)0x0)) {
        (**(code **)(iVar4 + 0xc))(iVar2,uVar3,0);
      }
    }
    else if ((iVar4 != 0) && (*(code **)(iVar4 + 0xc) != (code *)0x0)) {
      if (*(char *)(extraout_a2 + 2) == *(char *)(iVar4 + 0x18)) {
        (**(code **)(iVar4 + 0xc))(iVar2,uVar3,extraout_a2);
      }
    }
  }
  return;
}



/* ram:80030414 FUN_ram_80030414 */

bool FUN_ram_80030414(void)

{
  byte bVar1;
  ushort uVar2;
  byte bVar3;
  int iVar4;
  ushort uVar5;
  undefined8 uVar6;
  
  gp = 0x80b00;
  uVar6 = FUN_ram_80024c0e();
  iVar4 = (int)((ulonglong)uVar6 >> 0x20);
  uVar2 = *(ushort *)(iVar4 + 4);
  bVar1 = *(byte *)(iVar4 + 2);
  uVar5 = uVar2 & 0x7ff;
  bVar3 = (byte)((int)(uint)uVar2 >> 0xb) & 3;
  if ((char)bVar1 < '\0') {
    iVar4 = (bVar1 & 0x7f) * 0xc + (int)uVar6 * 0x3fc;
    *(ushort *)(&DAT_ram_00090a7a + iVar4) = uVar5;
    (&DAT_ram_00090a79)[iVar4] = bVar3;
  }
  else {
    iVar4 = (uint)bVar1 * 0xc + (int)uVar6 * 0x3fc;
    *(ushort *)(&DAT_ram_00090b3a + iVar4) = uVar5;
    (&DAT_ram_00090b39)[iVar4] = bVar3;
  }
  iVar4 = FUN_ram_8002ff72();
  return iVar4 == 0;
}



/* ram:80030488 FUN_ram_80030488 */

void FUN_ram_80030488(void)

{
  undefined1 *puVar1;
  
  gp = 0x80b00;
  puVar1 = (undefined1 *)FUN_ram_80024c0e();
  FUN_ram_80037546(&DAT_ram_80039088);
  FUN_ram_80037546("Setup: bmRequestType 0x%02x, bRequest 0x%02x, wValue 0x%04x, wIndex 0x%04x, wLength 0x%04x\r\n"
                   ,*puVar1,puVar1[1],*(undefined2 *)(puVar1 + 2),*(undefined2 *)(puVar1 + 4),
                   *(undefined2 *)(puVar1 + 6));
  FUN_ram_80037546(&DAT_ram_80038cec);
  return;
}



/* ram:80031438 FUN_ram_80031438 */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void FUN_ram_80031438(void)

{
  gp = 0x80b00;
  _DAT_ram_e6000008 = _DAT_ram_e6000000 + 24000;
  _DAT_ram_e600000c = (uint)(_DAT_ram_e6000000 + 24000 < _DAT_ram_e6000000) + _DAT_ram_e6000004;
  _mie = _mie | 0x80;
  return;
}



/* ram:80031462 FUN_ram_80031462 */

void FUN_ram_80031462(void)

{
  gp = 0x80b00;
  FUN_ram_80024c0e();
  FUN_ram_800321b6(&DAT_ram_00087918,&DAT_ram_0008b918);
  FUN_ram_80031438();
  FUN_ram_80031568();
  return;
}



/* ram:80031484 thunk_FUN_ram_80031462 */

void thunk_FUN_ram_80031462(void)

{
  gp = 0x80b00;
  FUN_ram_80024c0e();
  FUN_ram_800321b6(&DAT_ram_00087918,&DAT_ram_0008b918);
  FUN_ram_80031438();
  FUN_ram_80031568();
  return;
}



/* ram:80031488 FUN_ram_80031488 */

void FUN_ram_80031488(void)

{
  undefined8 uVar1;
  
  uVar1 = FUN_ram_80024c0e();
  FUN_ram_80037546("Exception occurred! cause: %ld, epc: %ld\n",(int)uVar1,
                   (int)((ulonglong)uVar1 >> 0x20));
  do {
                    /* WARNING: Do nothing block with infinite loop */
  } while( true );
}



/* ram:8003149e FUN_ram_8003149e */

void FUN_ram_8003149e(undefined4 param_1,undefined4 param_2,int param_3,undefined4 param_4)

{
  undefined4 *puVar1;
  undefined4 *puVar2;
  
  gp = 0x80b00;
  puVar1 = (undefined4 *)(param_3 + 4U & 0xfffffffc);
  puVar2 = puVar1 + -0x24;
  do {
    *puVar2 = 0xdeadbeef;
    puVar2 = puVar2 + 1;
  } while (puVar1 != puVar2);
  puVar1[-0x23] = param_4;
  puVar1[-0x1a] = param_2;
  puVar1[-0x24] = param_1;
  puVar1[-0x20] = &DAT_ram_0008d338;
  puVar1[-0x22] = 0x1880;
  return;
}



/* ram:800314de FUN_ram_800314de */

void FUN_ram_800314de(undefined4 param_1,undefined4 param_2)

{
  gp = 0x80b00;
  if (DAT_ram_0008d2c4 == 0) {
    DAT_ram_0008d2cc = param_1;
  }
  DAT_ram_0008d2c8 = param_2;
  DAT_ram_0008d2c4 = 1;
  return;
}



/* ram:80031500 FUN_ram_80031500 */

undefined4 FUN_ram_80031500(void)

{
  gp = 0x80b00;
  return DAT_ram_0008d2d0;
}



/* ram:80031560 FUN_ram_80031560 */

undefined4 FUN_ram_80031560(void)

{
  gp = 0x80b00;
  return 0;
}



/* ram:80031568 FUN_ram_80031568 */

void FUN_ram_80031568(void)

{
  undefined **ppuVar1;
  
  gp = 0x80b00;
  FUN_ram_80024c0e();
  for (ppuVar1 = &PTR_s_rti_board_start_ram_8003ae8c_ram_8003c8b0;
      ppuVar1 < &PTR_s_rti_board_end_ram_8003ae7c_ram_8003c8b8; ppuVar1 = ppuVar1 + 2) {
    (*(code *)ppuVar1[1])();
  }
  return;
}



/* ram:800315c0 FUN_ram_800315c0 */

void FUN_ram_800315c0(void)

{
  int iVar1;
  
  gp = 0x80b00;
  FUN_ram_80024c0e();
  iVar1 = FUN_ram_80032dee(&DAT_ram_8003927c,&DAT_ram_800315b0,0,0x1000,10,0x14);
  if (iVar1 == 0) {
    FUN_ram_80032192("tid != RT_NULL","rt_application_init",0xdb);
  }
  FUN_ram_80033080(iVar1);
  return;
}



/* ram:80031606 FUN_ram_80031606 */

undefined4 FUN_ram_80031606(void)

{
  gp = 0x80b00;
  FUN_ram_80024c0e();
  FUN_ram_80021f28();
  thunk_FUN_ram_80031462();
  FUN_ram_80031d7e();
  FUN_ram_800336f4();
  FUN_ram_800328a6();
  FUN_ram_800315c0();
  FUN_ram_80033702();
  FUN_ram_800316da();
  FUN_ram_800329c6();
  return 0;
}



/* ram:80031632 FUN_ram_80031632 */

undefined4 FUN_ram_80031632(void)

{
  gp = 0x80b00;
  FUN_ram_80024c0e();
  FUN_ram_80031606();
  return 0;
}



/* ram:80031640 FUN_ram_80031640 */

void FUN_ram_80031640(int param_1)

{
  int *piVar1;
  int iVar2;
  
  iVar2 = DAT_ram_00080580;
  gp = 0x80b00;
  piVar1 = (int *)(DAT_ram_00080580 + 4);
  DAT_ram_00080580 = param_1 + 0x1c;
  *piVar1 = param_1 + 0x1c;
  *(int *)(param_1 + 0x1c) = iVar2;
  *(int **)(param_1 + 0x20) = &DAT_ram_00080580;
  return;
}



/* ram:80031654 FUN_ram_80031654 */

int * FUN_ram_80031654(void)

{
  int *piVar1;
  int *piVar2;
  int iVar3;
  int *piVar4;
  
  gp = 0x80b00;
  FUN_ram_80024c0e();
  piVar1 = DAT_ram_00080580;
  piVar2 = (int *)0x0;
  if ((int **)DAT_ram_00080580 != &DAT_ram_00080580) {
    FUN_ram_80021f28();
    iVar3 = *piVar1;
    piVar4 = (int *)piVar1[1];
    piVar2 = piVar1 + -7;
    *(int **)(iVar3 + 4) = piVar4;
    *piVar4 = iVar3;
    piVar1[1] = (int)piVar1;
    *piVar1 = (int)piVar1;
    FUN_ram_80021f2e();
  }
  return piVar2;
}



/* ram:800316da FUN_ram_800316da */

void FUN_ram_800316da(void)

{
  undefined1 auStack_10 [16];
  
  gp = 0x80b00;
  FUN_ram_80024c0e();
  FUN_ram_8003211a(auStack_10,"tidle%d",0);
  FUN_ram_80032ce0(&DAT_ram_0008bb28,auStack_10,&LAB_ram_80031682,0,&DAT_ram_0008b928,0x200,0x1f,
                   0x20);
  FUN_ram_80033080(&DAT_ram_0008bb28);
  return;
}



/* ram:80031728 FUN_ram_80031728 */

void FUN_ram_80031728(int param_1)

{
  gp = 0x80b00;
  FUN_ram_80033000(param_1 + -0x1c);
  return;
}



/* ram:8003172e FUN_ram_8003172e */

void FUN_ram_8003172e(void)

{
  undefined4 *puVar1;
  int iVar2;
  int extraout_a2;
  int *piVar3;
  undefined4 *puVar4;
  undefined8 uVar5;
  
  gp = 0x80b00;
  uVar5 = FUN_ram_80024c0e();
  iVar2 = (int)((ulonglong)uVar5 >> 0x20);
  puVar1 = (undefined4 *)uVar5;
  FUN_ram_80032ece(iVar2);
  if (extraout_a2 != 0) {
    if (extraout_a2 != 1) {
      FUN_ram_80032192(&DAT_ram_8003929c,"_ipc_list_suspend",0xa4);
      gp = 0x80b00;
      return;
    }
    for (puVar4 = (undefined4 *)*puVar1; puVar1 != puVar4; puVar4 = (undefined4 *)*puVar4) {
      if (*(byte *)(iVar2 + 0x3d) < *(byte *)((int)puVar4 + 0x21)) {
        piVar3 = (int *)puVar4[1];
        *piVar3 = iVar2 + 0x1c;
        *(int **)(iVar2 + 0x20) = piVar3;
        puVar4[1] = iVar2 + 0x1c;
        *(undefined4 **)(iVar2 + 0x1c) = puVar4;
        gp = 0x80b00;
        return;
      }
    }
  }
  piVar3 = (int *)puVar1[1];
  *piVar3 = iVar2 + 0x1c;
  *(int **)(iVar2 + 0x20) = piVar3;
  puVar1[1] = iVar2 + 0x1c;
  *(undefined4 **)(iVar2 + 0x1c) = puVar1;
  return;
}



/* ram:8003179a FUN_ram_8003179a */

undefined4 FUN_ram_8003179a(void)

{
  int iVar1;
  undefined8 uVar2;
  
  gp = 0x80b00;
  uVar2 = FUN_ram_80024c0e();
  iVar1 = (int)uVar2;
  if (iVar1 == 0) {
    FUN_ram_80032192("mutex != RT_NULL","rt_mutex_init",0x2eb);
  }
  FUN_ram_80032684(iVar1,3,(int)((ulonglong)uVar2 >> 0x20));
  *(int *)(iVar1 + 0x20) = iVar1 + 0x1c;
  *(int *)(iVar1 + 0x1c) = iVar1 + 0x1c;
  *(undefined4 *)(iVar1 + 0x24) = 0xff0001;
  *(undefined4 *)(iVar1 + 0x28) = 0;
  *(undefined1 *)(iVar1 + 0x11) = 1;
  return 0;
}



/* ram:800317e6 FUN_ram_800317e6 */

int FUN_ram_800317e6(void)

{
  int iVar1;
  undefined4 uVar2;
  int iVar3;
  undefined4 uVar4;
  undefined4 uVar5;
  int iVar6;
  undefined8 uVar7;
  int iStack_4;
  
  gp = 0x80b00;
  uVar7 = FUN_ram_80024bf4();
  iStack_4 = (int)((ulonglong)uVar7 >> 0x20);
  iVar1 = (int)uVar7;
  uVar2 = FUN_ram_80021f28();
  iVar3 = FUN_ram_80032b68();
  if (iVar3 != 0) {
    FUN_ram_80032192(&DAT_ram_8003929c,"rt_mutex_take",0x399);
  }
  uVar4 = FUN_ram_80021f28();
  iVar3 = FUN_ram_80032d48();
  if (iVar3 == 0) {
    FUN_ram_80032192(&DAT_ram_8003929c,"rt_mutex_take",0x399);
  }
  uVar5 = FUN_ram_80021f28();
  iVar3 = FUN_ram_80031af6();
  if (iVar3 != 0) {
    FUN_ram_80032192(&DAT_ram_8003929c,"rt_mutex_take",0x399);
  }
  FUN_ram_80021f2e(uVar5);
  FUN_ram_80021f2e(uVar4);
  FUN_ram_80021f2e(uVar2);
  if (iVar1 == 0) {
    FUN_ram_80032192("mutex != RT_NULL","rt_mutex_take",0x39c);
  }
  iVar3 = FUN_ram_8003287a(iVar1);
  if (iVar3 != 3) {
    FUN_ram_80032192("rt_object_get_type(&mutex->parent.parent) == RT_Object_Class_Mutex",
                     "rt_mutex_take",0x39d);
  }
  iVar3 = FUN_ram_80032d48();
  uVar2 = FUN_ram_80021f28();
  iVar6 = *(int *)(iVar1 + 0x28);
  *(undefined4 *)(iVar3 + 0x38) = 0;
  if (iVar6 != iVar3) {
    if (*(short *)(iVar1 + 0x24) == 0) {
      if (iStack_4 == 0) {
        *(undefined4 *)(iVar3 + 0x38) = 0xfffffffe;
        FUN_ram_80021f2e();
        gp = 0x80b00;
        return -2;
      }
      if (*(byte *)(iVar3 + 0x3d) < *(byte *)(iVar6 + 0x3d)) {
        FUN_ram_80033110(iVar6,2,iVar3 + 0x3d);
      }
      FUN_ram_8003172e(iVar1 + 0x1c,iVar3,*(undefined1 *)(iVar1 + 0x11));
      if (0 < iStack_4) {
        FUN_ram_80033486(iVar3 + 0x54,0,&iStack_4);
        FUN_ram_80033310(iVar3 + 0x54);
      }
      FUN_ram_80021f2e(uVar2);
      FUN_ram_80032a08();
      if (*(int *)(iVar3 + 0x38) != 0) {
        gp = 0x80b00;
        return *(int *)(iVar3 + 0x38);
      }
      uVar2 = FUN_ram_80021f28();
      goto LAB_ram_800318d2;
    }
    *(short *)(iVar1 + 0x24) = *(short *)(iVar1 + 0x24) + -1;
    *(int *)(iVar1 + 0x28) = iVar3;
    *(undefined1 *)(iVar1 + 0x26) = *(undefined1 *)(iVar3 + 0x3d);
  }
  if (*(char *)(iVar1 + 0x27) == -1) {
    FUN_ram_80021f2e();
    gp = 0x80b00;
    return -3;
  }
  *(char *)(iVar1 + 0x27) = *(char *)(iVar1 + 0x27) + '\x01';
LAB_ram_800318d2:
  FUN_ram_80021f2e(uVar2);
  return 0;
}



/* ram:80031966 FUN_ram_80031966 */

undefined4 FUN_ram_80031966(void)

{
  char cVar1;
  bool bVar2;
  int iVar3;
  int iVar4;
  undefined4 uVar5;
  undefined4 uVar6;
  int iVar7;
  
  gp = 0x80b00;
  iVar3 = FUN_ram_80024c0e();
  if (iVar3 == 0) {
    FUN_ram_80032192("mutex != RT_NULL","rt_mutex_release",0x449);
  }
  iVar4 = FUN_ram_8003287a(iVar3);
  if (iVar4 != 3) {
    FUN_ram_80032192("rt_object_get_type(&mutex->parent.parent) == RT_Object_Class_Mutex",
                     "rt_mutex_release",0x44a);
  }
  uVar5 = FUN_ram_80021f28();
  iVar4 = FUN_ram_80032d48();
  if (iVar4 == 0) {
    FUN_ram_80032192(&DAT_ram_8003929c,"rt_mutex_release",0x44f);
  }
  uVar6 = FUN_ram_80021f28();
  iVar4 = FUN_ram_80031af6();
  if (iVar4 != 0) {
    FUN_ram_80032192(&DAT_ram_8003929c,"rt_mutex_release",0x44f);
  }
  FUN_ram_80021f2e(uVar6);
  FUN_ram_80021f2e(uVar5);
  iVar4 = FUN_ram_80032d48();
  uVar5 = FUN_ram_80021f28();
  iVar7 = *(int *)(iVar3 + 0x28);
  if (iVar7 != iVar4) {
    *(undefined4 *)(iVar4 + 0x38) = 0xffffffff;
    FUN_ram_80021f2e();
    gp = 0x80b00;
    return 0xffffffff;
  }
  cVar1 = *(char *)(iVar3 + 0x27);
  *(char *)(iVar3 + 0x27) = cVar1 + -1;
  if (cVar1 == '\x01') {
    if (*(char *)(iVar3 + 0x26) != *(char *)(iVar7 + 0x3d)) {
      FUN_ram_80033110(iVar7,2,iVar3 + 0x26);
    }
    iVar4 = *(int *)(iVar3 + 0x1c);
    if (iVar4 == iVar3 + 0x1c) {
      if (*(short *)(iVar3 + 0x24) != -1) {
        *(short *)(iVar3 + 0x24) = *(short *)(iVar3 + 0x24) + 1;
        *(undefined4 *)(iVar3 + 0x28) = 0;
        *(undefined1 *)(iVar3 + 0x26) = 0xff;
        goto LAB_ram_80031a9e;
      }
    }
    else {
      *(int *)(iVar3 + 0x28) = iVar4 + -0x1c;
      *(undefined1 *)(iVar3 + 0x26) = *(undefined1 *)(iVar4 + 0x21);
      if (*(char *)(iVar3 + 0x27) != -1) {
        *(char *)(iVar3 + 0x27) = *(char *)(iVar3 + 0x27) + '\x01';
        FUN_ram_80031728();
        bVar2 = true;
        goto LAB_ram_80031a76;
      }
    }
    FUN_ram_80021f2e(uVar5);
    uVar5 = 0xfffffffd;
  }
  else {
LAB_ram_80031a9e:
    bVar2 = false;
LAB_ram_80031a76:
    FUN_ram_80021f2e(uVar5);
    if (bVar2) {
      FUN_ram_80032a08();
    }
    uVar5 = 0;
  }
  return uVar5;
}



/* ram:80031ab2 FUN_ram_80031ab2 */

void FUN_ram_80031ab2(void)

{
  gp = 0x80b00;
  FUN_ram_80024c0e();
  FUN_ram_80021f28();
  DAT_ram_0008d2d4 = DAT_ram_0008d2d4 + '\x01';
  FUN_ram_80021f2e();
  return;
}



/* ram:80031ad4 FUN_ram_80031ad4 */

void FUN_ram_80031ad4(void)

{
  gp = 0x80b00;
  FUN_ram_80024c0e();
  FUN_ram_80021f28();
  DAT_ram_0008d2d4 = DAT_ram_0008d2d4 + -1;
  FUN_ram_80021f2e();
  return;
}



/* ram:80031af6 FUN_ram_80031af6 */

undefined1 FUN_ram_80031af6(void)

{
  undefined1 uVar1;
  
  gp = 0x80b00;
  FUN_ram_80024c0e();
  FUN_ram_80021f28();
  uVar1 = DAT_ram_0008d2d4;
  FUN_ram_80021f2e();
  return uVar1;
}



/* ram:80031b14 FUN_ram_80031b14 */

char * FUN_ram_80031b14(char *param_1,char *param_2,uint param_3,int param_4,int param_5,int param_6
                       ,byte param_7)

{
  byte bVar1;
  char *pcVar2;
  int iVar3;
  char *pcVar4;
  int iVar5;
  char cVar6;
  uint uVar7;
  char cVar8;
  int iVar9;
  char acStack_11 [17];
  
  gp = 0x80b00;
  if ((param_7 & 0x40) == 0) {
    pcVar2 = "0123456789abcdef";
  }
  else {
    pcVar2 = "0123456789ABCDEF";
  }
  bVar1 = param_7 & 0x10;
  if (bVar1 == 0) {
    cVar8 = ' ';
    if ((param_7 & 1) != 0) {
      cVar8 = '0';
    }
  }
  else {
    param_7 = param_7 & 0xfe;
    cVar8 = ' ';
  }
  if ((param_7 & 2) == 0) {
    cVar6 = '\0';
LAB_ram_80031b9e:
    if (param_3 == 0) {
      acStack_11[1] = 0x30;
      iVar9 = 1;
      goto LAB_ram_80031baa;
    }
  }
  else {
    if (-1 < (int)param_3) {
      cVar6 = '+';
      if ((param_7 & 4) == 0) {
        cVar6 = (param_7 & 8) << 2;
      }
      goto LAB_ram_80031b9e;
    }
    param_3 = -param_3;
    cVar6 = '-';
  }
  iVar9 = 0;
  pcVar4 = acStack_11 + 1;
  do {
    if (param_4 == 10) {
      uVar7 = param_3 % 10;
      param_3 = param_3 / 10;
    }
    else {
      uVar7 = param_3 & 0xf;
      param_3 = param_3 >> 4;
    }
    iVar9 = iVar9 + 1;
    *pcVar4 = pcVar2[uVar7];
    pcVar4 = pcVar4 + 1;
  } while (param_3 != 0);
LAB_ram_80031baa:
  iVar3 = iVar9;
  if (iVar9 < param_6) {
    iVar3 = param_6;
  }
  param_5 = param_5 - iVar3;
  if ((param_7 & 0x11) == 0) {
    pcVar2 = param_1;
    if ((cVar6 != '\0') && (0 < param_5)) {
      param_5 = param_5 + -1;
    }
    for (; 0 < (int)(param_1 + (param_5 - (int)pcVar2)); pcVar2 = pcVar2 + 1) {
      if (pcVar2 < param_2) {
        *pcVar2 = ' ';
      }
    }
    iVar5 = param_5;
    if (param_5 < 0) {
      iVar5 = 0;
    }
    param_1 = param_1 + iVar5;
    param_5 = (param_5 + -1) - iVar5;
  }
  if (cVar6 != '\0') {
    if (param_1 < param_2) {
      *param_1 = cVar6;
    }
    param_5 = param_5 + -1;
    param_1 = param_1 + 1;
  }
  pcVar2 = param_1;
  if (bVar1 == 0) {
    for (; 0 < (int)(param_1 + (param_5 - (int)pcVar2)); pcVar2 = pcVar2 + 1) {
      if (pcVar2 < param_2) {
        *pcVar2 = cVar8;
      }
    }
    iVar5 = param_5;
    if (param_5 < 0) {
      iVar5 = 0;
    }
    param_1 = param_1 + iVar5;
    param_5 = (param_5 + -1) - iVar5;
    pcVar2 = param_1;
  }
  for (; iVar9 < (int)(pcVar2 + (iVar3 - (int)param_1)); param_1 = param_1 + 1) {
    if (param_1 < param_2) {
      *param_1 = '0';
    }
  }
  iVar5 = 0;
  if (iVar9 <= iVar3) {
    iVar5 = iVar3 - iVar9;
  }
  pcVar2 = pcVar2 + iVar5;
  while ((pcVar4 = pcVar2, iVar9 + -1 != -1 && (param_6 != 0))) {
    if (pcVar2 < param_2) {
      *pcVar2 = acStack_11[iVar9];
    }
    pcVar2 = pcVar2 + 1;
    iVar9 = iVar9 + -1;
  }
  for (; 0 < (int)(pcVar2 + (param_5 - (int)pcVar4)); pcVar4 = pcVar4 + 1) {
    if (pcVar4 < param_2) {
      *pcVar4 = ' ';
    }
  }
  if (param_5 < 0) {
    param_5 = 0;
  }
  return pcVar2 + param_5;
}



/* ram:80031cb4 FUN_ram_80031cb4 */

undefined4 FUN_ram_80031cb4(void)

{
  int iVar1;
  undefined4 uVar2;
  
  gp = 0x80b00;
  FUN_ram_80024c0e();
  iVar1 = FUN_ram_80032d48();
  uVar2 = 0;
  if (iVar1 != 0) {
    uVar2 = FUN_ram_800317e6(&DAT_ram_0008bbb8,0xffffffff);
  }
  return uVar2;
}



/* ram:80031cd4 FUN_ram_80031cd4 */

void FUN_ram_80031cd4(byte *param_1,byte param_2,uint param_3)

{
  byte *pbVar1;
  uint uVar2;
  int iVar3;
  
  gp = 0x80b00;
  if ((3 < param_3) && (((uint)param_1 & 3) == 0)) {
    iVar3 = (uint)param_2 * 0x1010101;
    for (pbVar1 = param_1; (byte *)0xf < param_1 + (param_3 - (int)pbVar1); pbVar1 = pbVar1 + 0x10)
    {
      *(int *)pbVar1 = iVar3;
      *(int *)(pbVar1 + 4) = iVar3;
      *(int *)(pbVar1 + 8) = iVar3;
      *(int *)(pbVar1 + 0xc) = iVar3;
    }
    uVar2 = param_3 + (param_3 >> 4) * -0x10;
    param_1 = param_1 + (param_3 >> 4) * 0x10;
    for (pbVar1 = param_1; (byte *)0x3 < param_1 + (uVar2 - (int)pbVar1); pbVar1 = pbVar1 + 4) {
      *(int *)pbVar1 = iVar3;
    }
    param_3 = uVar2 + (uVar2 >> 2) * -4;
    param_1 = param_1 + (uVar2 >> 2) * 4;
  }
  pbVar1 = param_1 + param_3;
  for (; param_1 != pbVar1; param_1 = param_1 + 1) {
    *param_1 = param_2;
  }
  return;
}



/* ram:80031d56 FUN_ram_80031d56 */

undefined4 FUN_ram_80031d56(void)

{
  char cVar1;
  undefined4 uVar2;
  char *pcVar3;
  char *pcVar4;
  char *pcVar5;
  int extraout_a2;
  int iVar6;
  undefined8 uVar7;
  
  gp = 0x80b00;
  uVar7 = FUN_ram_80024c0e();
  uVar2 = (undefined4)uVar7;
  iVar6 = extraout_a2;
  do {
    if (iVar6 == 0) {
      gp = 0x80b00;
      return uVar2;
    }
    pcVar5 = (char *)((ulonglong)uVar7 >> 0x20);
    pcVar3 = (char *)uVar7;
    cVar1 = *pcVar5;
    pcVar4 = pcVar3 + 1;
    uVar7 = CONCAT44(pcVar5 + 1,pcVar4);
    *pcVar3 = cVar1;
    iVar6 = iVar6 + -1;
  } while (cVar1 != '\0');
  FUN_ram_80024cb6(pcVar4,0);
  return uVar2;
}



/* ram:80031d7e FUN_ram_80031d7e */

void FUN_ram_80031d7e(void)

{
  gp = 0x80b00;
  return;
}



/* ram:80031d80 FUN_ram_80031d80 */

int FUN_ram_80031d80(void)

{
  byte bVar1;
  byte *pbVar2;
  byte *pbVar3;
  byte bVar4;
  byte *extraout_a2;
  byte *pbVar5;
  uint uVar6;
  undefined1 *puVar7;
  uint *extraout_a3;
  undefined4 uVar8;
  uint uVar9;
  byte *pbVar10;
  uint uVar11;
  int iVar12;
  int iVar13;
  uint uVar14;
  uint *puVar15;
  uint *puVar16;
  byte *pbVar17;
  int iVar18;
  undefined8 uVar19;
  
  gp = 0x80b00;
  uVar19 = FUN_ram_80024be6();
  pbVar2 = (byte *)uVar19;
  pbVar17 = pbVar2 + (int)((ulonglong)uVar19 >> 0x20);
  pbVar5 = extraout_a2;
  puVar16 = extraout_a3;
  if (pbVar17 < pbVar2) {
    uVar19 = CONCAT44(~(uint)pbVar2,pbVar2);
    pbVar17 = (byte *)0xffffffff;
  }
  do {
    iVar18 = (int)((ulonglong)uVar19 >> 0x20);
    pbVar3 = (byte *)uVar19;
    bVar4 = *pbVar5;
    if (bVar4 == 0) {
      if (iVar18 != 0) {
        if (pbVar3 < pbVar17) {
          *pbVar3 = 0;
        }
        else {
          pbVar17[-1] = 0;
        }
      }
      return (int)pbVar3 - (int)pbVar2;
    }
    if (bVar4 != 0x25) {
      if (pbVar3 < pbVar17) {
        *pbVar3 = bVar4;
      }
      pbVar10 = pbVar3 + 1;
      puVar15 = puVar16;
      goto LAB_ram_80031dc6;
    }
    uVar14 = 0;
    while( true ) {
      while( true ) {
        while( true ) {
          while( true ) {
            uVar11 = (uint)pbVar5[1];
            pbVar10 = pbVar5 + 1;
            if (uVar11 != 0x2b) break;
            uVar14 = uVar14 | 4;
            pbVar5 = pbVar10;
          }
          if (0x2b < uVar11) break;
          if (uVar11 == 0x20) {
            uVar14 = uVar14 | 8;
            pbVar5 = pbVar10;
          }
          else {
            if (uVar11 != 0x23) goto LAB_ram_80031e5c;
            uVar14 = uVar14 | 0x20;
            pbVar5 = pbVar10;
          }
        }
        if (uVar11 != 0x2d) break;
        uVar14 = uVar14 | 0x10;
        pbVar5 = pbVar10;
      }
      if (uVar11 != 0x30) break;
      uVar14 = uVar14 | 1;
      pbVar5 = pbVar10;
    }
    uVar9 = 0;
    if (uVar11 - 0x30 < 10) {
      for (; *pbVar10 - 0x30 < 10; pbVar10 = pbVar10 + 1) {
        uVar9 = (uVar9 * 10 + (uint)*pbVar10) - 0x30;
      }
    }
    else {
LAB_ram_80031e5c:
      uVar9 = 0xffffffff;
      if (uVar11 == 0x2a) {
        uVar9 = *puVar16;
        pbVar10 = pbVar5 + 2;
        puVar16 = puVar16 + 1;
        if ((int)uVar9 < 0) {
          uVar9 = -uVar9;
          uVar14 = uVar14 | 0x10;
        }
      }
    }
    uVar11 = 0xffffffff;
    pbVar5 = pbVar10;
    if (*pbVar10 == 0x2e) {
      pbVar5 = pbVar10 + 1;
      if (pbVar10[1] - 0x30 < 10) {
        uVar11 = 0;
        for (; *pbVar5 - 0x30 < 10; pbVar5 = pbVar5 + 1) {
          uVar11 = (uVar11 * 10 + (uint)*pbVar5) - 0x30;
        }
      }
      else {
        if (pbVar10[1] != 0x2a) {
          uVar11 = 0;
          goto LAB_ram_80031ec4;
        }
        uVar11 = *puVar16;
        pbVar5 = pbVar10 + 2;
        puVar16 = puVar16 + 1;
      }
      if ((int)uVar11 < 0) {
        uVar11 = 0;
      }
    }
LAB_ram_80031ec4:
    bVar4 = *pbVar5;
    if ((bVar4 & 0xfb) == 0x68) {
      pbVar5 = pbVar5 + 1;
    }
    else {
      bVar4 = 0;
    }
    bVar1 = *pbVar5;
    puVar15 = puVar16;
    if (0x78 < bVar1) {
switchD_ram_80031f56_caseD_65:
      if (pbVar3 < pbVar17) {
        *pbVar3 = 0x25;
      }
      pbVar10 = pbVar3 + 1;
      if (*pbVar5 == 0) {
        pbVar5 = pbVar5 + -1;
      }
      else {
        if (pbVar10 < pbVar17) {
          pbVar3[1] = *pbVar5;
        }
        pbVar10 = pbVar3 + 2;
      }
      goto LAB_ram_80031dc6;
    }
    if (bVar1 < 99) {
      if (bVar1 != 0x25) {
        uVar14 = uVar14 | 0x40;
        if (bVar1 == 0x58) goto switchD_ram_80031f56_caseD_78;
        goto switchD_ram_80031f56_caseD_65;
      }
      if (pbVar3 < pbVar17) {
        *pbVar3 = 0x25;
      }
      pbVar10 = pbVar3 + 1;
      goto LAB_ram_80031dc6;
    }
    switch(bVar1) {
    case 99:
      uVar11 = uVar9;
      pbVar10 = pbVar3;
      if ((uVar14 & 0x10) == 0) {
        while (0 < (int)(uVar11 - 1)) {
          if (pbVar10 < pbVar17) {
            *pbVar10 = 0x20;
          }
          uVar11 = uVar11 - 1;
          pbVar10 = pbVar10 + 1;
        }
        iVar12 = uVar9 - 1;
        iVar13 = 0;
        if (0 < (int)uVar9) {
          iVar13 = iVar12;
        }
        pbVar3 = pbVar3 + iVar13;
        if ((int)uVar9 < 1) {
          uVar9 = 1;
        }
        uVar9 = (iVar12 - uVar9) + 1;
      }
      puVar15 = puVar16 + 1;
      if (pbVar3 < pbVar17) {
        *pbVar3 = (byte)*puVar16;
      }
      for (pbVar10 = pbVar3 + 1; 0 < (int)(pbVar3 + (uVar9 - (int)pbVar10)); pbVar10 = pbVar10 + 1)
      {
        if (pbVar10 < pbVar17) {
          *pbVar10 = 0x20;
        }
      }
      iVar13 = 0;
      if (0 < (int)uVar9) {
        iVar13 = uVar9 - 1;
      }
      pbVar10 = pbVar3 + 1 + iVar13;
      goto LAB_ram_80031dc6;
    case 100:
    case 0x69:
      uVar14 = uVar14 | 2;
    case 0x75:
      uVar8 = 10;
      break;
    default:
      goto switchD_ram_80031f56_caseD_65;
    case 0x6f:
      uVar8 = 8;
      break;
    case 0x70:
      if (uVar9 == 0xffffffff) {
        uVar14 = uVar14 | 1;
        uVar9 = 8;
      }
      uVar8 = 0x10;
      goto LAB_ram_800320e2;
    case 0x73:
      puVar7 = (undefined1 *)*puVar16;
      puVar15 = puVar16 + 1;
      if (puVar7 == (undefined1 *)0x0) {
        puVar7 = &DAT_ram_8003932c;
      }
      for (uVar6 = 0; (uVar6 != uVar9 && (puVar7[uVar6] != '\0')); uVar6 = uVar6 + 1) {
      }
      if ((0 < (int)uVar11) && ((int)uVar11 < (int)uVar6)) {
        uVar6 = uVar11;
      }
      pbVar10 = pbVar3;
      if ((uVar14 & 0x10) == 0) {
        for (; (int)uVar6 < (int)(pbVar3 + (uVar9 - (int)pbVar10)); pbVar10 = pbVar10 + 1) {
          if (pbVar10 < pbVar17) {
            *pbVar10 = 0x20;
          }
        }
        iVar13 = 0;
        if ((int)uVar6 <= (int)uVar9) {
          iVar13 = uVar9 - uVar6;
        }
        pbVar3 = pbVar3 + iVar13;
        iVar13 = 0;
        if ((int)uVar6 <= (int)uVar9) {
          iVar13 = -(uVar9 - uVar6);
        }
        uVar9 = (uVar9 - 1) + iVar13;
      }
      for (uVar14 = 0; uVar14 != uVar6; uVar14 = uVar14 + 1) {
        if (pbVar3 + uVar14 < pbVar17) {
          pbVar3[uVar14] = puVar7[uVar14];
        }
      }
      pbVar3 = pbVar3 + uVar6;
      for (pbVar10 = pbVar3; (int)uVar6 < (int)(pbVar3 + (uVar9 - (int)pbVar10));
          pbVar10 = pbVar10 + 1) {
        if (pbVar10 < pbVar17) {
          *pbVar10 = 0x20;
        }
      }
      iVar13 = 0;
      if ((int)uVar6 <= (int)uVar9) {
        iVar13 = uVar9 - uVar6;
      }
      pbVar10 = pbVar3 + iVar13;
      goto LAB_ram_80031dc6;
    case 0x78:
switchD_ram_80031f56_caseD_78:
      uVar8 = 0x10;
    }
    if ((bVar4 == 0x6c) || (bVar4 != 0x68)) {
LAB_ram_800320e2:
      uVar6 = *puVar16;
    }
    else if ((uVar14 & 2) == 0) {
      uVar6 = *puVar16 & 0xffff;
    }
    else {
      uVar6 = (uint)(short)*puVar16;
    }
    pbVar10 = (byte *)FUN_ram_80031b14(pbVar3,pbVar17,uVar6,uVar8,uVar9,uVar11,uVar14);
    puVar15 = puVar16 + 1;
LAB_ram_80031dc6:
    uVar19 = CONCAT44(iVar18,pbVar10);
    pbVar5 = pbVar5 + 1;
    puVar16 = puVar15;
  } while( true );
}



/* ram:80032110 FUN_ram_80032110 */

void FUN_ram_80032110(undefined4 param_1,undefined4 param_2,undefined4 param_3)

{
  gp = 0x80b00;
  FUN_ram_80031d80(param_1,0xffffffff,param_2,param_3);
  return;
}



/* ram:8003211a FUN_ram_8003211a */

void FUN_ram_8003211a(void)

{
  gp = 0x80b00;
  FUN_ram_80032110();
  return;
}



/* ram:80032138 FUN_ram_80032138 */

int FUN_ram_80032138(uint param_1)

{
  int iVar1;
  
  gp = 0x80b00;
  iVar1 = 0;
  if (param_1 != 0) {
    if ((param_1 & 0xff) != 0) {
      return (byte)(&DAT_ram_8003af94)[param_1 & 0xff] + 1;
    }
    if ((param_1 >> 8 & 0xff) != 0) {
      return (byte)(&DAT_ram_8003af94)[(int)param_1 >> 8 & 0xff] + 9;
    }
    if ((param_1 >> 0x10 & 0xff) != 0) {
      return (byte)(&DAT_ram_8003af94)[(int)param_1 >> 0x10 & 0xff] + 0x11;
    }
    iVar1 = (byte)(&DAT_ram_8003af94)[param_1 >> 0x18] + 0x19;
  }
  return iVar1;
}



/* ram:80032192 FUN_ram_80032192 */

void FUN_ram_80032192(void)

{
  gp = 0x80b00;
  FUN_ram_80024c0e();
  if (DAT_ram_0008d2d8 == (code *)0x0) {
    do {
    } while( true );
  }
  (*DAT_ram_0008d2d8)();
  return;
}



/* ram:800321b6 FUN_ram_800321b6 */

void FUN_ram_800321b6(void)

{
  uint uVar1;
  uint uVar2;
  undefined8 uVar3;
  
  gp = 0x80b00;
  uVar3 = FUN_ram_80024c0e();
  uVar1 = (int)uVar3 + 3U & 0xfffffffc;
  uVar2 = (uint)((ulonglong)uVar3 >> 0x20) & 0xfffffffc;
  if (uVar2 <= uVar1) {
    FUN_ram_80032192(&DAT_ram_80039334,"rt_system_heap_init",0x5d4);
  }
  DAT_ram_0008d2dc = FUN_ram_80032326(&DAT_ram_8003934c,(int)uVar3,uVar2 - uVar1);
  FUN_ram_8003179a(&DAT_ram_0008bbb8,&DAT_ram_8003934c,1);
  return;
}



/* ram:80032210 FUN_ram_80032210 */

void FUN_ram_80032210(void)

{
  int iVar1;
  
  gp = 0x80b00;
  iVar1 = FUN_ram_80024c0e();
  if (iVar1 != 0) {
    FUN_ram_80032192("level == RT_EOK","_heap_unlock",0x57e);
  }
  iVar1 = FUN_ram_80032d48();
  if (iVar1 != 0) {
    FUN_ram_80031966(&DAT_ram_0008bbb8);
  }
  return;
}



/* ram:80032244 FUN_ram_80032244 */

undefined4 FUN_ram_80032244(void)

{
  undefined4 uVar1;
  undefined4 uVar2;
  
  gp = 0x80b00;
  uVar1 = FUN_ram_80024c0e();
  uVar2 = FUN_ram_80031cb4();
  uVar1 = FUN_ram_800323b0(DAT_ram_0008d2dc,uVar1);
  FUN_ram_80032210(uVar2);
  return uVar1;
}



/* ram:8003226e FUN_ram_8003226e */

void FUN_ram_8003226e(int param_1)

{
  undefined4 uVar1;
  undefined4 uVar2;
  
  gp = 0x80b00;
  if (param_1 != 0) {
    uVar1 = FUN_ram_80024c0e();
    uVar2 = FUN_ram_80031cb4();
    FUN_ram_8003252e(uVar1);
    FUN_ram_80032210(uVar2);
    return;
  }
  return;
}



/* ram:8003228c FUN_ram_8003228c */

void FUN_ram_8003228c(void)

{
  int iVar1;
  uint *puVar2;
  uint uVar3;
  int iVar4;
  uint *puVar5;
  uint uVar6;
  undefined8 uVar7;
  
  gp = 0x80b00;
  uVar7 = FUN_ram_80024c0e();
  puVar2 = (uint *)((ulonglong)uVar7 >> 0x20);
  iVar1 = (int)uVar7;
  if (puVar2 < *(uint **)(iVar1 + 0x30)) {
    FUN_ram_80032192("(rt_uint8_t *)mem >= m->heap_ptr","plug_holes",0x82);
  }
  if (*(uint **)(iVar1 + 0x34) <= puVar2) {
    FUN_ram_80032192("(rt_uint8_t *)mem < (rt_uint8_t *)m->heap_end","plug_holes",0x83);
  }
  iVar4 = *(int *)(iVar1 + 0x30);
  puVar5 = (uint *)(puVar2[1] + iVar4);
  if (((puVar2 != puVar5) && ((*puVar5 & 1) == 0)) && (*(uint **)(iVar1 + 0x34) != puVar5)) {
    if (*(uint **)(iVar1 + 0x38) == puVar5) {
      *(uint **)(iVar1 + 0x38) = puVar2;
    }
    *puVar5 = 0;
    uVar6 = puVar5[1];
    puVar2[1] = uVar6;
    *(int *)(uVar6 + iVar4 + 8) = (int)puVar2 - iVar4;
  }
  uVar6 = puVar2[2];
  puVar5 = (uint *)(iVar4 + uVar6);
  if ((puVar2 != puVar5) && ((*puVar5 & 1) == 0)) {
    if (*(uint **)(iVar1 + 0x38) == puVar2) {
      *(uint **)(iVar1 + 0x38) = puVar5;
    }
    uVar3 = puVar2[1];
    *puVar2 = 0;
    puVar5[1] = uVar3;
    *(uint *)(iVar4 + uVar3 + 8) = uVar6;
  }
  return;
}



/* ram:80032326 FUN_ram_80032326 */

uint FUN_ram_80032326(undefined4 param_1,int param_2,int param_3)

{
  uint *puVar1;
  uint *puVar2;
  int extraout_a5;
  uint uVar3;
  uint uVar4;
  int iVar5;
  undefined8 uVar6;
  
  gp = 0x80b00;
  if (0x18 < (param_2 + param_3 & 0xfffffffcU)) {
    uVar6 = FUN_ram_80024bf4();
    uVar4 = (int)((ulonglong)uVar6 >> 0x20) + 3U & 0xfffffffc;
    puVar1 = (uint *)(uVar4 + 0x40);
    uVar3 = 0;
    if (puVar1 <= (uint *)(extraout_a5 - 0x18U)) {
      FUN_ram_80031cd4(uVar4,0,0x40);
      FUN_ram_80032684(uVar4,0xc,(int)uVar6);
      iVar5 = (extraout_a5 - (int)puVar1) + -0x18;
      *(char **)(uVar4 + 0x1c) = "small";
      *(uint **)(uVar4 + 0x20) = puVar1;
      *(int *)(uVar4 + 0x24) = iVar5;
      *(int *)(uVar4 + 0x3c) = iVar5;
      *(uint **)(uVar4 + 0x30) = puVar1;
      uVar3 = (extraout_a5 - (int)puVar1) - 0xc;
      *puVar1 = uVar4;
      *(uint *)(uVar4 + 0x44) = uVar3;
      *(undefined4 *)(uVar4 + 0x48) = 0;
      puVar2 = (uint *)((int)puVar1 + uVar3);
      *(uint **)(uVar4 + 0x34) = puVar2;
      *puVar2 = uVar4 | 1;
      puVar2[1] = uVar3;
      puVar2[2] = uVar3;
      *(uint **)(uVar4 + 0x38) = puVar1;
      uVar3 = uVar4;
    }
    return uVar3;
  }
  return 0;
}



/* ram:800323b0 FUN_ram_800323b0 */

uint * FUN_ram_800323b0(void)

{
  uint uVar1;
  uint *puVar2;
  uint uVar3;
  int iVar4;
  uint uVar5;
  int iVar6;
  uint uVar7;
  uint uVar8;
  uint *puVar9;
  uint uVar10;
  uint *puVar11;
  uint uVar12;
  undefined8 uVar13;
  
  gp = 0x80b00;
  uVar13 = FUN_ram_80024c0e();
  iVar6 = (int)((ulonglong)uVar13 >> 0x20);
  uVar3 = (uint)uVar13;
  if (iVar6 != 0) {
    if (uVar3 == 0) {
      FUN_ram_80032192("m != RT_NULL","rt_smem_alloc",0x120);
    }
    iVar4 = FUN_ram_8003287a(uVar3);
    if (iVar4 != 0xc) {
      FUN_ram_80032192("rt_object_get_type(&m->parent) == RT_Object_Class_Memory","rt_smem_alloc",
                       0x121);
    }
    iVar4 = FUN_ram_80032850(uVar3);
    if (iVar4 == 0) {
      FUN_ram_80032192("rt_object_is_systemobject(&m->parent)","rt_smem_alloc",0x122);
    }
    uVar5 = iVar6 + 3U & 0xfffffffc;
    if (uVar5 < 0xc) {
      uVar5 = 0xc;
    }
    uVar7 = *(uint *)(uVar3 + 0x3c);
    if (uVar5 <= uVar7) {
      puVar11 = *(uint **)(uVar3 + 0x38);
      iVar6 = *(int *)(uVar3 + 0x30);
      uVar10 = (int)puVar11 - iVar6;
      while (uVar8 = uVar10, uVar8 <= uVar7 - uVar5) {
        puVar2 = (uint *)(iVar6 + uVar8);
        uVar10 = puVar2[1];
        if ((*puVar2 & 1) == 0) {
          uVar1 = (uVar10 - uVar8) - 0xc;
          if (uVar5 <= uVar1) {
            iVar4 = *(int *)(uVar3 + 0x28);
            uVar12 = *(uint *)(uVar3 + 0x2c);
            if (uVar1 < uVar5 + 0x18) {
              uVar7 = iVar4 + (uVar10 - uVar8);
            }
            else {
              uVar1 = uVar8 + uVar5 + 0xc;
              puVar9 = (uint *)(iVar6 + uVar1);
              puVar9[1] = uVar10;
              puVar9[2] = uVar8;
              *puVar9 = uVar3 & 0xfffffffe;
              puVar2[1] = uVar1;
              if (puVar9[1] != uVar7 + 0xc) {
                *(uint *)(puVar9[1] + iVar6 + 8) = uVar1;
              }
              uVar7 = iVar4 + 0xc + uVar5;
            }
            *(uint *)(uVar3 + 0x28) = uVar7;
            if (uVar12 < uVar7) {
              *(uint *)(uVar3 + 0x2c) = uVar7;
            }
            *puVar2 = uVar3 | 1;
            if (puVar11 == puVar2) {
              while ((puVar11 = *(uint **)(uVar3 + 0x38), (*puVar11 & 1) != 0 &&
                     (*(uint **)(uVar3 + 0x34) != puVar11))) {
                *(uint *)(uVar3 + 0x38) = puVar11[1] + iVar6;
              }
            }
            if (*(uint **)(uVar3 + 0x34) < (uint *)(uVar5 + 0xc + (int)puVar2)) {
              FUN_ram_80032192("(rt_ubase_t)mem + SIZEOF_STRUCT_MEM + size <= (rt_ubase_t)small_mem->heap_end"
                               ,"rt_smem_alloc",0x189);
            }
            if (((uint)puVar2 & 3) != 0) {
              FUN_ram_80032192("(rt_ubase_t)((rt_uint8_t *)mem + SIZEOF_STRUCT_MEM) % RT_ALIGN_SIZE == 0"
                               ,"rt_smem_alloc",0x18a);
            }
            if (((uint)puVar2 & 3) == 0) {
              gp = 0x80b00;
              return puVar2 + 3;
            }
            FUN_ram_80032192("(((rt_ubase_t)mem) & (RT_ALIGN_SIZE - 1)) == 0","rt_smem_alloc",0x18b)
            ;
            gp = 0x80b00;
            return puVar2 + 3;
          }
        }
      }
    }
  }
  return (uint *)0x0;
}



/* ram:8003252e FUN_ram_8003252e */

void FUN_ram_8003252e(int param_1)

{
  uint uVar1;
  uint uVar2;
  int iVar3;
  uint uVar4;
  uint uVar5;
  
  gp = 0x80b00;
  if (param_1 != 0) {
    uVar2 = FUN_ram_80024c0e();
    if ((uVar2 & 3) != 0) {
      FUN_ram_80032192("(((rt_ubase_t)rmem) & (RT_ALIGN_SIZE - 1)) == 0","rt_smem_free",0x20c);
    }
    uVar5 = uVar2 - 0xc;
    uVar1 = *(uint *)(uVar2 - 0xc) & 0xfffffffe;
    if (*(uint *)(uVar2 - 0xc) < 2) {
      FUN_ram_80032192("small_mem != RT_NULL","rt_smem_free",0x218);
    }
    if ((*(uint *)(uVar2 - 0xc) & 1) == 0) {
      FUN_ram_80032192("MEM_ISUSED(mem)","rt_smem_free",0x219);
    }
    iVar3 = FUN_ram_8003287a(uVar1);
    if (iVar3 != 0xc) {
      FUN_ram_80032192("rt_object_get_type(&small_mem->parent.parent) == RT_Object_Class_Memory",
                       "rt_smem_free",0x21a);
    }
    iVar3 = FUN_ram_80032850(uVar1);
    if (iVar3 == 0) {
      FUN_ram_80032192("rt_object_is_systemobject(&small_mem->parent.parent)","rt_smem_free",0x21b);
    }
    if ((uVar2 < *(uint *)(uVar1 + 0x30)) || (*(uint *)(uVar1 + 0x34) <= uVar2)) {
      FUN_ram_80032192("(rt_uint8_t *)rmem >= (rt_uint8_t *)small_mem->heap_ptr && (rt_uint8_t *)rmem < (rt_uint8_t *)small_mem->heap_end"
                       ,"rt_smem_free",0x21c);
    }
    if (uVar1 != (*(uint *)(*(int *)(uVar1 + 0x30) + *(int *)(uVar2 - 8)) & 0xfffffffe)) {
      FUN_ram_80032192("MEM_POOL(&small_mem->heap_ptr[mem->next]) == small_mem","rt_smem_free",0x21e
                      );
    }
    uVar4 = *(uint *)(uVar1 + 0x38);
    *(uint *)(uVar2 - 0xc) = uVar1;
    if (uVar5 < uVar4) {
      *(uint *)(uVar1 + 0x38) = uVar5;
    }
    *(uint *)(uVar1 + 0x28) =
         (*(int *)(uVar1 + 0x28) - *(int *)(uVar2 - 8)) + (uVar5 - *(int *)(uVar1 + 0x30));
    FUN_ram_8003228c(uVar1,uVar5);
    return;
  }
  return;
}



/* ram:8003265a FUN_ram_8003265a */

undefined4 * FUN_ram_8003265a(int param_1)

{
  int *piVar1;
  int iVar2;
  
  gp = 0x80b00;
  piVar1 = &DAT_ram_00080388;
  iVar2 = 0;
  do {
    if (*piVar1 == param_1) {
      return &DAT_ram_00080388 + iVar2 * 4;
    }
    iVar2 = iVar2 + 1;
    piVar1 = piVar1 + 4;
  } while (iVar2 != 9);
  return (undefined4 *)0x0;
}



/* ram:80032684 FUN_ram_80032684 */

void FUN_ram_80032684(void)

{
  int iVar1;
  int iVar2;
  undefined4 extraout_a2;
  int iVar3;
  int *piVar4;
  undefined8 uVar5;
  
  gp = 0x80b00;
  uVar5 = FUN_ram_80024be6();
  iVar1 = (int)uVar5;
  iVar2 = FUN_ram_8003265a((int)((ulonglong)uVar5 >> 0x20));
  if (iVar2 == 0) {
    FUN_ram_80032192("information != RT_NULL","rt_object_init",0x156);
  }
  FUN_ram_80032b0c();
  for (piVar4 = *(int **)(iVar2 + 4); (int *)(iVar2 + 4) != piVar4; piVar4 = (int *)*piVar4) {
    if ((int *)iVar1 == piVar4 + -5) {
      FUN_ram_80032192("obj != object","rt_object_init",0x166);
    }
  }
  FUN_ram_80032b2a();
  *(byte *)(iVar1 + 0x10) = (byte)((ulonglong)uVar5 >> 0x20) | 0x80;
  FUN_ram_80031d56(iVar1,extraout_a2,0x10);
  FUN_ram_80021f28();
  iVar3 = *(int *)(iVar2 + 4);
  *(int *)(iVar3 + 4) = iVar1 + 0x14;
  *(int *)(iVar1 + 0x14) = iVar3;
  *(int *)(iVar2 + 4) = iVar1 + 0x14;
  *(int *)(iVar1 + 0x18) = iVar2 + 4;
  FUN_ram_80021f2e();
  return;
}



/* ram:80032714 FUN_ram_80032714 */

void FUN_ram_80032714(void)

{
  int iVar1;
  int iVar2;
  int *piVar3;
  
  gp = 0x80b00;
  iVar1 = FUN_ram_80024c0e();
  if (iVar1 == 0) {
    FUN_ram_80032192("object != RT_NULL","rt_object_detach",0x193);
  }
  *(undefined1 *)(iVar1 + 0x10) = 0;
  FUN_ram_80021f28();
  iVar2 = *(int *)(iVar1 + 0x14);
  piVar3 = *(int **)(iVar1 + 0x18);
  *(int **)(iVar2 + 4) = piVar3;
  *piVar3 = iVar2;
  *(int *)(iVar1 + 0x18) = iVar1 + 0x14;
  *(int *)(iVar1 + 0x14) = iVar1 + 0x14;
  FUN_ram_80021f2e();
  return;
}



/* ram:80032754 FUN_ram_80032754 */

int FUN_ram_80032754(void)

{
  int *piVar1;
  undefined4 uVar2;
  int iVar3;
  int iVar4;
  undefined8 uVar5;
  
  gp = 0x80b00;
  uVar5 = FUN_ram_80024bf4();
  uVar2 = FUN_ram_80021f28();
  iVar3 = FUN_ram_80031af6();
  if (iVar3 != 0) {
    FUN_ram_80032192(&DAT_ram_8003929c,"rt_object_allocate",0x1b7);
  }
  FUN_ram_80021f2e(uVar2);
  iVar3 = FUN_ram_8003265a((int)uVar5);
  if (iVar3 == 0) {
    FUN_ram_80032192("information != RT_NULL","rt_object_allocate",0x1bb);
  }
  iVar4 = FUN_ram_80032244(*(undefined4 *)(iVar3 + 0xc));
  if (iVar4 != 0) {
    piVar1 = (int *)(iVar3 + 4);
    FUN_ram_80031cd4(iVar4,0,*(undefined4 *)(iVar3 + 0xc));
    *(char *)(iVar4 + 0x10) = (char)uVar5;
    *(undefined1 *)(iVar4 + 0x11) = 0;
    FUN_ram_80031d56(iVar4,(int)((ulonglong)uVar5 >> 0x20),0x10);
    FUN_ram_80021f28();
    iVar3 = *piVar1;
    *(int *)(iVar3 + 4) = iVar4 + 0x14;
    *(int *)(iVar4 + 0x14) = iVar3;
    *piVar1 = iVar4 + 0x14;
    *(int **)(iVar4 + 0x18) = piVar1;
    FUN_ram_80021f2e();
  }
  return iVar4;
}



/* ram:800327ea FUN_ram_800327ea */

void FUN_ram_800327ea(void)

{
  int iVar1;
  int iVar2;
  int *piVar3;
  
  gp = 0x80b00;
  iVar1 = FUN_ram_80024c0e();
  if (iVar1 == 0) {
    FUN_ram_80032192("object != RT_NULL","rt_object_delete",0x1f5);
  }
  if (*(char *)(iVar1 + 0x10) < '\0') {
    FUN_ram_80032192("!(object->type & RT_Object_Class_Static)","rt_object_delete",0x1f6);
  }
  *(undefined1 *)(iVar1 + 0x10) = 0;
  FUN_ram_80021f28();
  iVar2 = *(int *)(iVar1 + 0x14);
  piVar3 = *(int **)(iVar1 + 0x18);
  *(int **)(iVar2 + 4) = piVar3;
  *piVar3 = iVar2;
  *(int *)(iVar1 + 0x18) = iVar1 + 0x14;
  *(int *)(iVar1 + 0x14) = iVar1 + 0x14;
  FUN_ram_80021f2e();
  FUN_ram_8003226e(iVar1);
  return;
}



/* ram:80032850 FUN_ram_80032850 */

uint FUN_ram_80032850(void)

{
  int iVar1;
  
  gp = 0x80b00;
  iVar1 = FUN_ram_80024c0e();
  if (iVar1 == 0) {
    FUN_ram_80032192("object != RT_NULL","rt_object_is_systemobject",0x218);
  }
  return (uint)(int)*(char *)(iVar1 + 0x10) >> 0x1f;
}



/* ram:8003287a FUN_ram_8003287a */

byte FUN_ram_8003287a(void)

{
  int iVar1;
  
  gp = 0x80b00;
  iVar1 = FUN_ram_80024c0e();
  if (iVar1 == 0) {
    FUN_ram_80032192("object != RT_NULL","rt_object_get_type",0x22b);
  }
  return *(byte *)(iVar1 + 0x10) & 0x7f;
}



/* ram:800328a6 FUN_ram_800328a6 */

void FUN_ram_800328a6(void)

{
  undefined4 *puVar1;
  
  gp = 0x80b00;
  DAT_ram_0008d2e8 = 0;
  puVar1 = &DAT_ram_0008bbe4;
  do {
    puVar1[1] = puVar1;
    *puVar1 = puVar1;
    puVar1 = puVar1 + 2;
  } while (puVar1 != (undefined4 *)&DAT_ram_0008bce4);
  DAT_ram_0008d2ec = 0;
  return;
}



/* ram:800328ce FUN_ram_800328ce */

void FUN_ram_800328ce(void)

{
  byte bVar1;
  int iVar2;
  int iVar3;
  int *piVar4;
  int iVar5;
  uint uVar6;
  int *piVar7;
  
  gp = 0x80b00;
  iVar2 = FUN_ram_80024c0e();
  if (iVar2 == 0) {
    FUN_ram_80032192("thread != RT_NULL","rt_schedule_insert_thread",0x2e7);
  }
  FUN_ram_80021f28();
  bVar1 = *(byte *)(iVar2 + 0x3c);
  if (DAT_ram_0008d2e4 == iVar2) {
    *(byte *)(iVar2 + 0x3c) = bVar1 & 0xf8 | 3;
  }
  else {
    *(byte *)(iVar2 + 0x3c) = bVar1 & 0xf8 | 1;
    uVar6 = (uint)*(byte *)(iVar2 + 0x3d);
    piVar7 = &DAT_ram_0008bbe4 + uVar6 * 2;
    iVar3 = iVar2 + 0x1c;
    if ((bVar1 & 8) == 0) {
      iVar5 = *piVar7;
      *(int *)(iVar5 + 4) = iVar3;
      *(int *)(iVar2 + 0x1c) = iVar5;
      *piVar7 = iVar3;
      *(int **)(iVar2 + 0x20) = piVar7;
    }
    else {
      piVar4 = (int *)(&DAT_ram_0008bbe8)[uVar6 * 2];
      *piVar4 = iVar3;
      *(int **)(iVar2 + 0x20) = piVar4;
      (&DAT_ram_0008bbe8)[uVar6 * 2] = iVar3;
      *(int **)(iVar2 + 0x1c) = piVar7;
    }
    DAT_ram_0008d2ec = *(uint *)(iVar2 + 0x40) | DAT_ram_0008d2ec;
  }
  FUN_ram_80021f2e();
  return;
}



/* ram:80032960 FUN_ram_80032960 */

void FUN_ram_80032960(void)

{
  int iVar1;
  int iVar2;
  int *piVar3;
  
  gp = 0x80b00;
  iVar1 = FUN_ram_80024c0e();
  if (iVar1 == 0) {
    FUN_ram_80032192("thread != RT_NULL","rt_schedule_remove_thread",0x351);
  }
  FUN_ram_80021f28();
  piVar3 = *(int **)(iVar1 + 0x20);
  iVar2 = *(int *)(iVar1 + 0x1c);
  *(int **)(iVar2 + 4) = piVar3;
  *piVar3 = iVar2;
  *(int *)(iVar1 + 0x20) = iVar1 + 0x1c;
  *(int *)(iVar1 + 0x1c) = iVar1 + 0x1c;
  if ((undefined4 *)(&DAT_ram_0008bbe4)[(uint)*(byte *)(iVar1 + 0x3d) * 2] ==
      &DAT_ram_0008bbe4 + (uint)*(byte *)(iVar1 + 0x3d) * 2) {
    DAT_ram_0008d2ec = ~*(uint *)(iVar1 + 0x40) & DAT_ram_0008d2ec;
  }
  FUN_ram_80021f2e();
  return;
}



/* ram:800329c6 FUN_ram_800329c6 */

void FUN_ram_800329c6(void)

{
  int iVar1;
  
  gp = 0x80b00;
  FUN_ram_80024c0e();
  iVar1 = FUN_ram_80032138(DAT_ram_0008d2ec);
  iVar1 = (&DAT_ram_0008bbe4)[(iVar1 + -1) * 2];
  DAT_ram_0008d2e4 = iVar1 + -0x1c;
  FUN_ram_80032960();
  *(undefined1 *)(iVar1 + 0x20) = 3;
  FUN_ram_80021f34(iVar1 + 8);
  return;
}



/* ram:80032a08 FUN_ram_80032a08 */

void FUN_ram_80032a08(void)

{
  byte bVar1;
  int iVar2;
  int iVar3;
  undefined4 uVar4;
  int iVar5;
  bool bVar6;
  uint uVar7;
  char *pcVar8;
  
  gp = 0x80b00;
  FUN_ram_80024bf4();
  uVar4 = FUN_ram_80021f28();
  if ((DAT_ram_0008d2e8 == 0) && (DAT_ram_0008d2ec != 0)) {
    iVar5 = FUN_ram_80032138();
    iVar2 = DAT_ram_0008d2e4;
    uVar7 = iVar5 - 1;
    bVar1 = *(byte *)(DAT_ram_0008d2e4 + 0x3c);
    iVar3 = (&DAT_ram_0008bbe4)[uVar7 * 2] + -0x1c;
    bVar6 = false;
    iVar5 = iVar3;
    if ((bVar1 & 7) == 3) {
      iVar5 = DAT_ram_0008d2e4;
      if (((uVar7 <= *(byte *)(DAT_ram_0008d2e4 + 0x3d)) &&
          (bVar6 = true, iVar5 = iVar3, *(byte *)(DAT_ram_0008d2e4 + 0x3d) == uVar7)) &&
         ((bVar1 & 8) == 0)) {
        bVar6 = false;
        iVar5 = DAT_ram_0008d2e4;
      }
      *(byte *)(DAT_ram_0008d2e4 + 0x3c) = bVar1 & 0xf7;
    }
    if (iVar2 == iVar5) {
      FUN_ram_80032960(iVar2);
      *(byte *)(DAT_ram_0008d2e4 + 0x3c) = *(byte *)(DAT_ram_0008d2e4 + 0x3c) & 0xf8 | 3;
    }
    else {
      DAT_ram_0008d2e0 = (undefined1)uVar7;
      DAT_ram_0008d2e4 = iVar5;
      if (bVar6) {
        FUN_ram_800328ce(iVar2);
      }
      FUN_ram_80032960(iVar5);
      *(byte *)(iVar5 + 0x3c) = *(byte *)(iVar5 + 0x3c) & 0xf8 | 3;
      pcVar8 = *(char **)(iVar5 + 0x30);
      if ((((*pcVar8 != '#') || (*(char **)(iVar5 + 0x24) <= pcVar8)) ||
          (pcVar8 + *(int *)(iVar5 + 0x34) < *(char **)(iVar5 + 0x24))) &&
         (iVar3 = FUN_ram_80021f28(), iVar3 != 0)) {
        do {
                    /* WARNING: Do nothing block with infinite loop */
        } while( true );
      }
      if (DAT_ram_0008d2d4 == '\0') {
        FUN_ram_80021f40();
      }
      else {
        FUN_ram_800314de(iVar2 + 0x24,iVar5 + 0x24);
      }
    }
  }
  FUN_ram_80021f2e(uVar4);
  return;
}



/* ram:80032b0c FUN_ram_80032b0c */

void FUN_ram_80032b0c(void)

{
  gp = 0x80b00;
  FUN_ram_80024c0e();
  FUN_ram_80021f28();
  DAT_ram_0008d2e8 = DAT_ram_0008d2e8 + 1;
  FUN_ram_80021f2e();
  return;
}



/* ram:80032b2a FUN_ram_80032b2a */

void FUN_ram_80032b2a(void)

{
  int iVar1;
  
  gp = 0x80b00;
  FUN_ram_80024c0e();
  FUN_ram_80021f28();
  iVar1 = (DAT_ram_0008d2e8 - 1) * 0x10000;
  DAT_ram_0008d2e8 = (ushort)((uint)iVar1 >> 0x10);
  if (iVar1 >> 0x10 < 1) {
    DAT_ram_0008d2e8 = 0;
    FUN_ram_80021f2e();
    if (DAT_ram_0008d2e4 != 0) {
      FUN_ram_80032a08();
    }
  }
  else {
    FUN_ram_80021f2e();
  }
  return;
}



/* ram:80032b68 FUN_ram_80032b68 */

undefined2 FUN_ram_80032b68(void)

{
  gp = 0x80b00;
  return DAT_ram_0008d2e8;
}



/* ram:80032c42 FUN_ram_80032c42 */

undefined4 FUN_ram_80032c42(void)

{
  int iVar1;
  undefined4 uVar2;
  undefined4 extraout_a2;
  undefined4 extraout_a3;
  undefined4 extraout_a4;
  uint extraout_a5;
  undefined4 extraout_a6;
  undefined8 uVar3;
  
  gp = 0x80b00;
  uVar3 = FUN_ram_80024c0e();
  iVar1 = (int)uVar3;
  *(int *)(iVar1 + 0x20) = iVar1 + 0x1c;
  *(int *)(iVar1 + 0x1c) = iVar1 + 0x1c;
  *(int *)(iVar1 + 0x28) = (int)((ulonglong)uVar3 >> 0x20);
  *(undefined4 *)(iVar1 + 0x2c) = extraout_a2;
  *(undefined4 *)(iVar1 + 0x30) = extraout_a3;
  *(undefined4 *)(iVar1 + 0x34) = extraout_a4;
  FUN_ram_80031cd4(extraout_a3,0x23,extraout_a4);
  uVar2 = FUN_ram_8003149e(*(undefined4 *)(iVar1 + 0x28),*(undefined4 *)(iVar1 + 0x2c),
                           *(int *)(iVar1 + 0x30) + *(int *)(iVar1 + 0x34) + -4,&DAT_ram_80032c08);
  *(undefined4 *)(iVar1 + 0x24) = uVar2;
  if (0x1f < extraout_a5) {
    FUN_ram_80032192("priority < RT_THREAD_PRIORITY_MAX","_thread_init",0xbd);
  }
  *(char *)(iVar1 + 0x3d) = (char)extraout_a5;
  *(undefined4 *)(iVar1 + 0x40) = 0;
  *(undefined4 *)(iVar1 + 0x44) = 0;
  *(undefined1 *)(iVar1 + 0x48) = 0;
  *(undefined4 *)(iVar1 + 0x4c) = extraout_a6;
  *(undefined4 *)(iVar1 + 0x50) = extraout_a6;
  *(undefined4 *)(iVar1 + 0x38) = 0;
  *(undefined1 *)(iVar1 + 0x3c) = 0;
  *(undefined4 *)(iVar1 + 0x88) = 0;
  *(undefined4 *)(iVar1 + 0x8c) = 0;
  FUN_ram_800331f0(iVar1 + 0x54,iVar1,&DAT_ram_80032b72,iVar1,0,0);
  return 0;
}



/* ram:80032ce0 FUN_ram_80032ce0 */

void FUN_ram_80032ce0(void)

{
  int iVar1;
  undefined4 extraout_a2;
  undefined4 extraout_a3;
  int extraout_a4;
  undefined4 extraout_a5;
  undefined4 extraout_a6;
  undefined4 extraout_a7;
  undefined8 uVar2;
  
  gp = 0x80b00;
  uVar2 = FUN_ram_80024be6();
  iVar1 = (int)uVar2;
  if (iVar1 == 0) {
    FUN_ram_80032192("thread != RT_NULL","rt_thread_init",0x133);
  }
  if (extraout_a4 == 0) {
    FUN_ram_80032192("stack_start != RT_NULL","rt_thread_init",0x134);
  }
  FUN_ram_80032684(iVar1,1,(int)((ulonglong)uVar2 >> 0x20));
  FUN_ram_80032c42(iVar1,extraout_a2,extraout_a3,extraout_a4,extraout_a5,extraout_a6,extraout_a7);
  return;
}



/* ram:80032d48 FUN_ram_80032d48 */

undefined4 FUN_ram_80032d48(void)

{
  gp = 0x80b00;
  return DAT_ram_0008d2e4;
}



/* ram:80032d52 FUN_ram_80032d52 */

undefined4 FUN_ram_80032d52(void)

{
  int iVar1;
  int iVar2;
  undefined4 uVar3;
  
  gp = 0x80b00;
  iVar1 = FUN_ram_80024c0e();
  if (iVar1 == 0) {
    FUN_ram_80032192("thread != RT_NULL","rt_thread_detach",0x191);
  }
  iVar2 = FUN_ram_8003287a(iVar1);
  if (iVar2 != 1) {
    FUN_ram_80032192("rt_object_get_type((rt_object_t)thread) == RT_Object_Class_Thread",
                     "rt_thread_detach",0x192);
  }
  iVar2 = FUN_ram_80032850(iVar1);
  if (iVar2 == 0) {
    FUN_ram_80032192("rt_object_is_systemobject((rt_object_t)thread)","rt_thread_detach",0x193);
  }
  if ((*(byte *)(iVar1 + 0x3c) & 7) != 4) {
    if ((*(byte *)(iVar1 + 0x3c) & 7) != 0) {
      FUN_ram_80032960(iVar1);
    }
    uVar3 = FUN_ram_80021f28();
    FUN_ram_80033284(iVar1 + 0x54);
    *(undefined1 *)(iVar1 + 0x3c) = 4;
    FUN_ram_80031640(iVar1);
    FUN_ram_80021f2e(uVar3);
  }
  return 0;
}



/* ram:80032dee FUN_ram_80032dee */

int FUN_ram_80032dee(void)

{
  int iVar1;
  int iVar2;
  undefined4 extraout_a2;
  undefined4 extraout_a3;
  undefined4 extraout_a4;
  undefined4 extraout_a5;
  undefined8 uVar3;
  
  gp = 0x80b00;
  uVar3 = FUN_ram_80024bf4();
  iVar1 = FUN_ram_80032754(1,(int)uVar3);
  if (iVar1 != 0) {
    iVar2 = FUN_ram_80032244(extraout_a3);
    if (iVar2 != 0) {
      FUN_ram_80032c42(iVar1,(int)((ulonglong)uVar3 >> 0x20),extraout_a2,iVar2,extraout_a3,
                       extraout_a4,extraout_a5);
      gp = 0x80b00;
      return iVar1;
    }
    FUN_ram_800327ea(iVar1);
  }
  return 0;
}



/* ram:80032e32 FUN_ram_80032e32 */

undefined4 FUN_ram_80032e32(void)

{
  int iVar1;
  int iVar2;
  undefined4 uVar3;
  
  gp = 0x80b00;
  iVar1 = FUN_ram_80024c0e();
  if (iVar1 == 0) {
    FUN_ram_80032192("thread != RT_NULL","rt_thread_delete",0x1f8);
  }
  iVar2 = FUN_ram_8003287a(iVar1);
  if (iVar2 != 1) {
    FUN_ram_80032192("rt_object_get_type((rt_object_t)thread) == RT_Object_Class_Thread",
                     "rt_thread_delete",0x1f9);
  }
  iVar2 = FUN_ram_80032850(iVar1);
  if (iVar2 != 0) {
    FUN_ram_80032192("rt_object_is_systemobject((rt_object_t)thread) == RT_FALSE","rt_thread_delete"
                     ,0x1fa);
  }
  if ((*(byte *)(iVar1 + 0x3c) & 7) != 4) {
    if ((*(byte *)(iVar1 + 0x3c) & 7) != 0) {
      FUN_ram_80032960(iVar1);
    }
    uVar3 = FUN_ram_80021f28();
    FUN_ram_80033284(iVar1 + 0x54);
    *(undefined1 *)(iVar1 + 0x3c) = 4;
    FUN_ram_80031640(iVar1);
    FUN_ram_80021f2e(uVar3);
  }
  return 0;
}



/* ram:80032ece FUN_ram_80032ece */

undefined4 FUN_ram_80032ece(void)

{
  int iVar1;
  int iVar2;
  undefined4 uVar3;
  
  gp = 0x80b00;
  iVar1 = FUN_ram_80024c0e();
  if (iVar1 == 0) {
    FUN_ram_80032192("thread != RT_NULL","rt_thread_suspend",0x34e);
  }
  iVar2 = FUN_ram_8003287a(iVar1);
  if (iVar2 != 1) {
    FUN_ram_80032192("rt_object_get_type((rt_object_t)thread) == RT_Object_Class_Thread",
                     "rt_thread_suspend",0x34f);
  }
  if (iVar1 != DAT_ram_0008d2e4) {
    FUN_ram_80032192("thread == rt_thread_self()","rt_thread_suspend",0x350);
  }
  uVar3 = 0xffffffff;
  if ((*(byte *)(iVar1 + 0x3c) & 5) == 1) {
    uVar3 = FUN_ram_80021f28(0xffffffff);
    FUN_ram_80032960(iVar1);
    *(byte *)(iVar1 + 0x3c) = *(byte *)(iVar1 + 0x3c) & 0xf8 | 2;
    FUN_ram_80033416(iVar1 + 0x54);
    FUN_ram_80021f2e(uVar3);
    uVar3 = 0;
  }
  return uVar3;
}



/* ram:80032f70 FUN_ram_80032f70 */

undefined4 FUN_ram_80032f70(void)

{
  int iVar1;
  int iVar2;
  undefined4 uVar3;
  undefined4 uStack_4;
  
  gp = 0x80b00;
  uStack_4 = FUN_ram_80024c0e();
  iVar1 = DAT_ram_0008d2e4;
  if (DAT_ram_0008d2e4 == 0) {
    FUN_ram_80032192("thread != RT_NULL","rt_thread_sleep",0x241);
  }
  iVar2 = FUN_ram_8003287a(iVar1);
  if (iVar2 != 1) {
    FUN_ram_80032192("rt_object_get_type((rt_object_t)thread) == RT_Object_Class_Thread",
                     "rt_thread_sleep",0x242);
  }
  uVar3 = FUN_ram_80021f28();
  *(undefined4 *)(iVar1 + 0x38) = 0;
  FUN_ram_80032ece(iVar1);
  FUN_ram_80033486(iVar1 + 0x54,0,&uStack_4);
  FUN_ram_80033310(iVar1 + 0x54);
  FUN_ram_80021f2e(uVar3);
  FUN_ram_80032a08();
  if (*(int *)(iVar1 + 0x38) == -2) {
    *(undefined4 *)(iVar1 + 0x38) = 0;
  }
  return *(undefined4 *)(iVar1 + 0x38);
}



/* ram:80032ffc thunk_FUN_ram_80032f70 */

undefined4 thunk_FUN_ram_80032f70(void)

{
  int iVar1;
  int iVar2;
  undefined4 uVar3;
  undefined4 uStack_4;
  
  gp = 0x80b00;
  uStack_4 = FUN_ram_80024c0e();
  iVar1 = DAT_ram_0008d2e4;
  if (DAT_ram_0008d2e4 == 0) {
    FUN_ram_80032192("thread != RT_NULL","rt_thread_sleep",0x241);
  }
  iVar2 = FUN_ram_8003287a(iVar1);
  if (iVar2 != 1) {
    FUN_ram_80032192("rt_object_get_type((rt_object_t)thread) == RT_Object_Class_Thread",
                     "rt_thread_sleep",0x242);
  }
  uVar3 = FUN_ram_80021f28();
  *(undefined4 *)(iVar1 + 0x38) = 0;
  FUN_ram_80032ece(iVar1);
  FUN_ram_80033486(iVar1 + 0x54,0,&uStack_4);
  FUN_ram_80033310(iVar1 + 0x54);
  FUN_ram_80021f2e(uVar3);
  FUN_ram_80032a08();
  if (*(int *)(iVar1 + 0x38) == -2) {
    *(undefined4 *)(iVar1 + 0x38) = 0;
  }
  return *(undefined4 *)(iVar1 + 0x38);
}



/* ram:80033000 FUN_ram_80033000 */

undefined4 FUN_ram_80033000(void)

{
  int iVar1;
  int iVar2;
  undefined4 uVar3;
  int *piVar4;
  
  gp = 0x80b00;
  iVar1 = FUN_ram_80024c0e();
  if (iVar1 == 0) {
    FUN_ram_80032192("thread != RT_NULL","rt_thread_resume",0x37a);
  }
  iVar2 = FUN_ram_8003287a(iVar1);
  if (iVar2 != 1) {
    FUN_ram_80032192("rt_object_get_type((rt_object_t)thread) == RT_Object_Class_Thread",
                     "rt_thread_resume",0x37b);
  }
  uVar3 = 0xffffffff;
  if ((*(byte *)(iVar1 + 0x3c) & 7) == 2) {
    uVar3 = FUN_ram_80021f28(0xffffffff);
    iVar2 = *(int *)(iVar1 + 0x1c);
    piVar4 = *(int **)(iVar1 + 0x20);
    *(int **)(iVar2 + 4) = piVar4;
    *piVar4 = iVar2;
    *(int *)(iVar1 + 0x20) = iVar1 + 0x1c;
    *(int *)(iVar1 + 0x1c) = iVar1 + 0x1c;
    FUN_ram_80033416(iVar1 + 0x54);
    FUN_ram_800328ce(iVar1);
    FUN_ram_80021f2e(uVar3);
    uVar3 = 0;
  }
  return uVar3;
}



/* ram:80033080 FUN_ram_80033080 */

undefined4 FUN_ram_80033080(void)

{
  int iVar1;
  int iVar2;
  
  gp = 0x80b00;
  iVar1 = FUN_ram_80024c0e();
  if (iVar1 == 0) {
    FUN_ram_80032192("thread != RT_NULL","rt_thread_startup",0x166);
  }
  if ((*(byte *)(iVar1 + 0x3c) & 7) != 0) {
    FUN_ram_80032192("(thread->stat & RT_THREAD_STAT_MASK) == RT_THREAD_INIT","rt_thread_startup",
                     0x167);
  }
  iVar2 = FUN_ram_8003287a(iVar1);
  if (iVar2 != 1) {
    FUN_ram_80032192("rt_object_get_type((rt_object_t)thread) == RT_Object_Class_Thread",
                     "rt_thread_startup",0x168);
  }
  *(int *)(iVar1 + 0x40) = 1 << (*(byte *)(iVar1 + 0x3d) & 0x1f);
  *(undefined1 *)(iVar1 + 0x3c) = 2;
  FUN_ram_80033000(iVar1);
  if (DAT_ram_0008d2e4 != 0) {
    FUN_ram_80032a08();
  }
  return 0;
}



/* ram:80033110 FUN_ram_80033110 */

undefined4 FUN_ram_80033110(void)

{
  byte bVar1;
  int iVar2;
  int iVar3;
  undefined4 uVar4;
  int iVar5;
  byte *extraout_a2;
  undefined8 uVar6;
  
  gp = 0x80b00;
  uVar6 = FUN_ram_80024bf4();
  iVar5 = (int)((ulonglong)uVar6 >> 0x20);
  iVar2 = (int)uVar6;
  if (iVar2 == 0) {
    FUN_ram_80032192("thread != RT_NULL","rt_thread_control",0x2d7);
  }
  iVar3 = FUN_ram_8003287a(iVar2);
  if (iVar3 != 1) {
    FUN_ram_80032192("rt_object_get_type((rt_object_t)thread) == RT_Object_Class_Thread",
                     "rt_thread_control",0x2d8);
  }
  if (iVar5 == 1) {
    iVar5 = FUN_ram_80032850(iVar2);
    if (iVar5 == 1) {
      uVar4 = FUN_ram_80032d52(iVar2);
    }
    else {
      uVar4 = FUN_ram_80032e32(iVar2);
    }
    FUN_ram_80032a08();
  }
  else {
    if (iVar5 == 2) {
      uVar4 = FUN_ram_80021f28();
      if ((*(byte *)(iVar2 + 0x3c) & 7) == 1) {
        FUN_ram_80032960(iVar2);
        bVar1 = *extraout_a2;
        *(byte *)(iVar2 + 0x3d) = bVar1;
        *(int *)(iVar2 + 0x40) = 1 << (bVar1 & 0x1f);
        FUN_ram_800328ce(iVar2);
      }
      else {
        bVar1 = *extraout_a2;
        *(byte *)(iVar2 + 0x3d) = bVar1;
        *(int *)(iVar2 + 0x40) = 1 << (bVar1 & 0x1f);
      }
      FUN_ram_80021f2e(uVar4);
    }
    else if (iVar5 == 0) {
      uVar4 = FUN_ram_80033080(iVar2);
      gp = 0x80b00;
      return uVar4;
    }
    uVar4 = 0;
  }
  return uVar4;
}



/* ram:800331de FUN_ram_800331de */

void FUN_ram_800331de(int param_1)

{
  int iVar1;
  int *piVar2;
  
  gp = 0x80b00;
  iVar1 = *(int *)(param_1 + 0x1c);
  piVar2 = *(int **)(param_1 + 0x20);
  *(int **)(iVar1 + 4) = piVar2;
  *piVar2 = iVar1;
  *(int *)(param_1 + 0x20) = param_1 + 0x1c;
  *(int *)(param_1 + 0x1c) = param_1 + 0x1c;
  return;
}



/* ram:800331f0 FUN_ram_800331f0 */

void FUN_ram_800331f0(void)

{
  int iVar1;
  int extraout_a2;
  undefined4 extraout_a3;
  uint extraout_a4;
  byte extraout_a5;
  undefined8 uVar2;
  
  gp = 0x80b00;
  uVar2 = FUN_ram_80024bf4();
  iVar1 = (int)uVar2;
  if (iVar1 == 0) {
    FUN_ram_80032192("timer != RT_NULL","rt_timer_init",0x110);
  }
  if (extraout_a2 == 0) {
    FUN_ram_80032192("timeout != RT_NULL","rt_timer_init",0x111);
  }
  if (0x7ffffffe < extraout_a4) {
    FUN_ram_80032192("time < RT_TICK_MAX / 2","rt_timer_init",0x112);
  }
  FUN_ram_80032684(iVar1,10,(int)((ulonglong)uVar2 >> 0x20));
  *(byte *)(iVar1 + 0x11) = extraout_a5 & 0xfe;
  *(int *)(iVar1 + 0x24) = extraout_a2;
  *(undefined4 *)(iVar1 + 0x28) = extraout_a3;
  *(undefined4 *)(iVar1 + 0x30) = 0;
  *(uint *)(iVar1 + 0x2c) = extraout_a4;
  *(int *)(iVar1 + 0x20) = iVar1 + 0x1c;
  *(int *)(iVar1 + 0x1c) = iVar1 + 0x1c;
  return;
}



/* ram:80033284 FUN_ram_80033284 */

undefined4 FUN_ram_80033284(void)

{
  int iVar1;
  int iVar2;
  undefined4 uVar3;
  
  gp = 0x80b00;
  iVar1 = FUN_ram_80024c0e();
  if (iVar1 == 0) {
    FUN_ram_80032192("timer != RT_NULL","rt_timer_detach",0x127);
  }
  iVar2 = FUN_ram_8003287a(iVar1);
  if (iVar2 != 10) {
    FUN_ram_80032192("rt_object_get_type(&timer->parent) == RT_Object_Class_Timer","rt_timer_detach"
                     ,0x128);
  }
  iVar2 = FUN_ram_80032850(iVar1);
  if (iVar2 == 0) {
    FUN_ram_80032192("rt_object_is_systemobject(&timer->parent)","rt_timer_detach",0x129);
  }
  uVar3 = FUN_ram_80021f28();
  FUN_ram_800331de(iVar1);
  *(byte *)(iVar1 + 0x11) = *(byte *)(iVar1 + 0x11) & 0xfe;
  FUN_ram_80021f2e(uVar3);
  FUN_ram_80032714(iVar1);
  return 0;
}



/* ram:80033310 FUN_ram_80033310 */

undefined4 FUN_ram_80033310(void)

{
  byte bVar1;
  bool bVar2;
  int iVar3;
  int iVar4;
  undefined4 uVar5;
  int *piVar6;
  int *piVar7;
  int *piVar8;
  
  gp = 0x80b00;
  iVar3 = FUN_ram_80024c0e();
  if (iVar3 == 0) {
    FUN_ram_80032192("timer != RT_NULL","rt_timer_start",0x1a2);
  }
  iVar4 = FUN_ram_8003287a(iVar3);
  if (iVar4 != 10) {
    FUN_ram_80032192("rt_object_get_type(&timer->parent) == RT_Object_Class_Timer","rt_timer_start",
                     0x1a3);
  }
  uVar5 = FUN_ram_80021f28();
  FUN_ram_800331de(iVar3);
  *(byte *)(iVar3 + 0x11) = *(byte *)(iVar3 + 0x11) & 0xfe;
  iVar4 = FUN_ram_80031500();
  bVar1 = *(byte *)(iVar3 + 0x11);
  iVar4 = iVar4 + *(int *)(iVar3 + 0x2c);
  *(int *)(iVar3 + 0x30) = iVar4;
  if ((bVar1 & 4) == 0) {
    piVar7 = &DAT_ram_0008d2fc;
  }
  else {
    piVar7 = &DAT_ram_0008d2f4;
  }
  piVar6 = piVar7;
  do {
    piVar8 = piVar6;
    piVar6 = (int *)*piVar8;
    if ((int *)piVar7[1] == piVar8) break;
  } while ((iVar4 == piVar6[5]) || (0x7ffffffe < (uint)(piVar6[5] - iVar4)));
  DAT_ram_0008d2f0 = DAT_ram_0008d2f0 + 1;
  piVar6[1] = iVar3 + 0x1c;
  *(int **)(iVar3 + 0x1c) = piVar6;
  *piVar8 = iVar3 + 0x1c;
  *(int **)(iVar3 + 0x20) = piVar8;
  *(byte *)(iVar3 + 0x11) = bVar1 | 1;
  bVar2 = false;
  if (((bVar1 & 4) != 0) && ((DAT_ram_00080588 == '\x01' && ((DAT_ram_0008bf20 & 7) == 2)))) {
    FUN_ram_80033000(&DAT_ram_0008bee4);
    bVar2 = true;
  }
  FUN_ram_80021f2e(uVar5);
  if (bVar2) {
    FUN_ram_80032a08();
  }
  return 0;
}



/* ram:80033416 FUN_ram_80033416 */

undefined4 FUN_ram_80033416(void)

{
  int iVar1;
  int iVar2;
  undefined4 uVar3;
  
  gp = 0x80b00;
  iVar1 = FUN_ram_80024c0e();
  if (iVar1 == 0) {
    FUN_ram_80032192("timer != RT_NULL","rt_timer_stop",0x21a);
  }
  iVar2 = FUN_ram_8003287a(iVar1);
  if (iVar2 != 10) {
    FUN_ram_80032192("rt_object_get_type(&timer->parent) == RT_Object_Class_Timer","rt_timer_stop",
                     0x21b);
  }
  uVar3 = 0xffffffff;
  if ((*(byte *)(iVar1 + 0x11) & 1) != 0) {
    uVar3 = FUN_ram_80021f28(0xffffffff);
    FUN_ram_800331de(iVar1);
    *(byte *)(iVar1 + 0x11) = *(byte *)(iVar1 + 0x11) & 0xfe;
    FUN_ram_80021f2e(uVar3);
    uVar3 = 0;
  }
  return uVar3;
}



/* ram:80033486 FUN_ram_80033486 */

undefined4 FUN_ram_80033486(void)

{
  int iVar1;
  int iVar2;
  undefined4 uVar3;
  uint *extraout_a2;
  byte bVar4;
  uint uVar5;
  undefined8 uVar6;
  
  gp = 0x80b00;
  uVar6 = FUN_ram_80024bf4();
  iVar1 = (int)uVar6;
  if (iVar1 == 0) {
    FUN_ram_80032192("timer != RT_NULL","rt_timer_control",0x23e);
  }
  iVar2 = FUN_ram_8003287a(iVar1);
  if (iVar2 != 10) {
    FUN_ram_80032192("rt_object_get_type(&timer->parent) == RT_Object_Class_Timer",
                     "rt_timer_control",0x23f);
  }
  uVar3 = FUN_ram_80021f28();
  switch((int)((ulonglong)uVar6 >> 0x20)) {
  case 0:
    if (0x7ffffffe < *extraout_a2) {
      FUN_ram_80032192("(*(rt_tick_t *)arg) < RT_TICK_MAX / 2","rt_timer_control",0x249);
    }
    *(uint *)(iVar1 + 0x2c) = *extraout_a2;
    goto LAB_ram_8003351a;
  case 1:
    uVar5 = *(uint *)(iVar1 + 0x2c);
    break;
  case 2:
    bVar4 = *(byte *)(iVar1 + 0x11) & 0xfd;
    goto LAB_ram_8003352c;
  case 3:
    bVar4 = *(byte *)(iVar1 + 0x11) | 2;
LAB_ram_8003352c:
    *(byte *)(iVar1 + 0x11) = bVar4;
    goto LAB_ram_8003351a;
  case 4:
    if ((*(byte *)(iVar1 + 0x11) & 1) == 0) {
      *extraout_a2 = 0;
      goto LAB_ram_8003351a;
    }
    uVar5 = 1;
    break;
  case 5:
    uVar5 = *(uint *)(iVar1 + 0x30);
    break;
  default:
    goto LAB_ram_8003351a;
  }
  *extraout_a2 = uVar5;
LAB_ram_8003351a:
  FUN_ram_80021f2e(uVar3);
  return 0;
}



/* ram:80033552 FUN_ram_80033552 */

void FUN_ram_80033552(void)

{
  int ****ppppiVar1;
  int iVar2;
  undefined4 uVar3;
  int ***pppiVar4;
  int ***pppiVar5;
  int ****ppppiVar6;
  int ***local_8;
  int ***pppiStack_4;
  
  gp = 0x80b00;
  FUN_ram_80024be6();
  local_8 = (int ***)&local_8;
  pppiStack_4 = (int ***)&local_8;
  iVar2 = FUN_ram_80031500();
  uVar3 = FUN_ram_80021f28();
  while (ppppiVar1 = DAT_ram_0008d2fc, (int *****)DAT_ram_0008d2fc != &DAT_ram_0008d2fc) {
    ppppiVar6 = DAT_ram_0008d2fc + -7;
    if (0x7ffffffe < (uint)(iVar2 - (int)DAT_ram_0008d2fc[5])) break;
    FUN_ram_800331de(ppppiVar6);
    if ((*(byte *)((int)ppppiVar1 + -0xb) & 2) == 0) {
      *(byte *)((int)ppppiVar1 + -0xb) = *(byte *)((int)ppppiVar1 + -0xb) & 0xfe;
    }
    pppiVar4 = ppppiVar1[3];
    local_8[1] = (int **)ppppiVar1;
    *ppppiVar1 = local_8;
    local_8 = (int ***)ppppiVar1;
    ppppiVar1[1] = (int ***)&local_8;
    (*(code *)ppppiVar1[2])(pppiVar4);
    iVar2 = FUN_ram_80031500();
    if ((int ****)local_8 != &local_8) {
      pppiVar4 = *ppppiVar1;
      pppiVar5 = ppppiVar1[1];
      pppiVar4[1] = (int **)pppiVar5;
      *pppiVar5 = (int **)pppiVar4;
      ppppiVar1[1] = (int ***)ppppiVar1;
      *ppppiVar1 = (int ***)ppppiVar1;
      if ((*(byte *)((int)ppppiVar1 + -0xb) & 3) == 3) {
        *(byte *)((int)ppppiVar1 + -0xb) = *(byte *)((int)ppppiVar1 + -0xb) & 0xfe;
        FUN_ram_80033310(ppppiVar6);
      }
    }
  }
  FUN_ram_80021f2e(uVar3);
  return;
}



/* ram:800335f8 FUN_ram_800335f8 */

void FUN_ram_800335f8(void)

{
  int ****ppppiVar1;
  undefined4 uVar2;
  int iVar3;
  int ***pppiVar4;
  int ***pppiVar5;
  int ***local_8;
  int ***pppiStack_4;
  
  gp = 0x80b00;
  FUN_ram_80024be6();
  local_8 = (int ***)&local_8;
  pppiStack_4 = (int ***)&local_8;
  uVar2 = FUN_ram_80021f28();
  while (ppppiVar1 = DAT_ram_0008d2f4, (int *****)DAT_ram_0008d2f4 != &DAT_ram_0008d2f4) {
    iVar3 = FUN_ram_80031500();
    if (0x7ffffffe < (uint)(iVar3 - (int)ppppiVar1[5])) break;
    FUN_ram_800331de(ppppiVar1 + -7);
    if ((*(byte *)((int)ppppiVar1 + -0xb) & 2) == 0) {
      *(byte *)((int)ppppiVar1 + -0xb) = *(byte *)((int)ppppiVar1 + -0xb) & 0xfe;
    }
    DAT_ram_00080588 = 0;
    local_8[1] = (int **)ppppiVar1;
    *ppppiVar1 = local_8;
    ppppiVar1[1] = (int ***)&local_8;
    local_8 = (int ***)ppppiVar1;
    FUN_ram_80021f2e(uVar2);
    (*(code *)ppppiVar1[2])(ppppiVar1[3]);
    uVar2 = FUN_ram_80021f28();
    DAT_ram_00080588 = 1;
    if ((int ****)local_8 != &local_8) {
      pppiVar4 = *ppppiVar1;
      pppiVar5 = ppppiVar1[1];
      pppiVar4[1] = (int **)pppiVar5;
      *pppiVar5 = (int **)pppiVar4;
      ppppiVar1[1] = (int ***)ppppiVar1;
      *ppppiVar1 = (int ***)ppppiVar1;
      if ((*(byte *)((int)ppppiVar1 + -0xb) & 3) == 3) {
        *(byte *)((int)ppppiVar1 + -0xb) = *(byte *)((int)ppppiVar1 + -0xb) & 0xfe;
        FUN_ram_80033310(ppppiVar1 + -7);
      }
    }
  }
  FUN_ram_80021f2e(uVar2);
  return;
}



/* ram:800336f4 FUN_ram_800336f4 */

void FUN_ram_800336f4(void)

{
  gp = 0x80b00;
  DAT_ram_0008d300 = &DAT_ram_0008d2fc;
  DAT_ram_0008d2fc = &DAT_ram_0008d2fc;
  return;
}



/* ram:80033702 FUN_ram_80033702 */

void FUN_ram_80033702(void)

{
  gp = 0x80b00;
  FUN_ram_80024c0e();
  DAT_ram_0008d2f8 = &DAT_ram_0008d2f4;
  DAT_ram_0008d2f4 = &DAT_ram_0008d2f4;
  FUN_ram_80032ce0(&DAT_ram_0008bee4,"timer",&LAB_ram_800336aa,0,&DAT_ram_0008bce4,0x200,4,10);
  FUN_ram_80033080(&DAT_ram_0008bee4);
  return;
}



/* ram:8003374c FUN_ram_8003374c */

void FUN_ram_8003374c(undefined2 *param_1,undefined1 param_2,undefined1 param_3,undefined4 param_4)

{
  gp = 0x80b00;
  *param_1 = 0;
  *(undefined1 *)(param_1 + 1) = param_2;
  *(undefined1 *)((int)param_1 + 3) = param_3;
  *(undefined4 *)(param_1 + 2) = param_4;
  return;
}



/* ram:8003375c FUN_ram_8003375c */

void FUN_ram_8003375c(byte *param_1,int param_2)

{
  byte bVar1;
  int iVar2;
  byte bVar3;
  int iVar4;
  
  gp = 0x80b00;
  bVar3 = param_1[3];
  bVar1 = *param_1;
  iVar2 = *(int *)(param_1 + 4);
  for (iVar4 = 0; iVar4 < (int)(uint)param_1[3]; iVar4 = iVar4 + 1) {
    *(undefined1 *)((uint)bVar1 * (uint)bVar3 + iVar4 + iVar2) = *(undefined1 *)(param_2 + iVar4);
  }
  bVar3 = *param_1 + 1;
  if (param_1[2] <= bVar3) {
    bVar3 = 0;
  }
  *param_1 = bVar3;
  return;
}



/* ram:800337a4 FUN_ram_800337a4 */

undefined4 FUN_ram_800337a4(byte *param_1,int param_2)

{
  byte bVar1;
  byte bVar2;
  int iVar3;
  int iVar4;
  
  gp = 0x80b00;
  bVar1 = param_1[1];
  if ((uint)*param_1 != (uint)bVar1) {
    bVar2 = param_1[3];
    iVar3 = *(int *)(param_1 + 4);
    for (iVar4 = 0; iVar4 < (int)(uint)param_1[3]; iVar4 = iVar4 + 1) {
      *(undefined1 *)(param_2 + iVar4) = *(undefined1 *)((uint)bVar2 * (uint)bVar1 + iVar4 + iVar3);
    }
    bVar1 = param_1[1];
    param_1[1] = bVar1 + 1;
    if (param_1[2] <= (byte)(bVar1 + 1)) {
      param_1[1] = 0;
    }
    return 1;
  }
  return 0;
}



/* ram:800337fc FUN_ram_800337fc */

bool FUN_ram_800337fc(char *param_1)

{
  gp = 0x80b00;
  return *param_1 != param_1[1];
}



/* ram:80033812 FUN_ram_80033812 */

void FUN_ram_80033812(void)

{
  uint uVar1;
  undefined8 uVar2;
  
  gp = 0x80b00;
  uVar2 = FUN_ram_80024c0e();
  FUN_ram_8002e7d4();
  for (uVar1 = 0; uVar1 != (uint)((ulonglong)uVar2 >> 0x2c); uVar1 = uVar1 + 1) {
    FUN_ram_8002eb02(uVar1 * 0x1000 + (int)uVar2);
  }
  FUN_ram_8002e7d6();
  return;
}



/* ram:8003383c FUN_ram_8003383c */

void FUN_ram_8003383c(void)

{
  undefined4 extraout_a2;
  uint uVar1;
  ulonglong uVar2;
  
  gp = 0x80b00;
  uVar2 = FUN_ram_80024c0e();
  FUN_ram_8002e7d4();
  uVar1 = (uint)(uVar2 >> 0x22);
  if ((uVar2 & 0x300000000) != 0) {
    uVar1 = uVar1 + 1;
  }
  FUN_ram_8002eb56((int)uVar2,extraout_a2,uVar1);
  FUN_ram_8002e7d6();
  return;
}



/* ram:80033868 FUN_ram_80033868 */

void FUN_ram_80033868(undefined4 param_1,undefined4 param_2,undefined4 param_3)

{
  gp = 0x80b00;
  FUN_ram_8002eb44(param_1,param_3,param_2);
  return;
}



/* ram:800338fe FUN_ram_800338fe */

int FUN_ram_800338fe(void)

{
  int iVar1;
  int extraout_a1;
  int extraout_a2;
  
  gp = 0x80b00;
  FUN_ram_80024bf4();
  for (iVar1 = 0; iVar1 < extraout_a2; iVar1 = iVar1 + 1) {
    thunk_FUN_ram_80034882(DAT_ram_8003b32c,*(undefined1 *)(extraout_a1 + iVar1));
  }
  return extraout_a2;
}



/* ram:8003398c FUN_ram_8003398c */

undefined4 FUN_ram_8003398c(void)

{
  gp = 0x80b00;
  return DAT_ram_0008d2a4;
}



/* ram:80033996 FUN_ram_80033996 */

int FUN_ram_80033996(uint param_1)

{
  uint uVar1;
  
  gp = 0x80b00;
  uVar1 = DAT_ram_0008d2a4;
  if (DAT_ram_0008d2a4 < param_1) {
    uVar1 = DAT_ram_0008d2a4 - 1;
  }
  return uVar1 - param_1;
}



/* ram:800339cc FUN_ram_800339cc */

void FUN_ram_800339cc(uint param_1)

{
  undefined4 uStack_c;
  undefined4 uStack_8;
  
  gp = 0x80b00;
  for (uStack_c = 0; uStack_c < param_1; uStack_c = uStack_c + 1) {
    for (uStack_8 = 0; uStack_8 < DAT_ram_0008d2a0 / 10000000; uStack_8 = uStack_8 + 1) {
    }
  }
  return;
}



/* ram:80033a2a thunk_FUN_ram_8002f964 */

undefined4 thunk_FUN_ram_8002f964(void)

{
  undefined4 uVar1;
  
  gp = 0x80b00;
  if (DAT_ram_0008057c == '\x03') {
    uVar1 = FUN_ram_80024c0e();
    FUN_ram_800300de(0,0x83,uVar1,0x40);
    return 1;
  }
  return 0;
}



/* ram:80033a2e FUN_ram_80033a2e */

void FUN_ram_80033a2e(void)

{
  gp = 0x80b00;
  if ((DAT_csreg_07ca & 2) == 0) {
    DAT_csreg_07ca = DAT_csreg_07ca | 0x6402;
  }
  return;
}



/* ram:80033a46 FUN_ram_80033a46 */

void FUN_ram_80033a46(void)

{
  gp = 0x80b00;
  if ((DAT_csreg_07ca & 2) != 0) {
    DAT_csreg_07ca = DAT_csreg_07ca & 0xfffffffd;
  }
  return;
}



/* ram:80033a56 FUN_ram_80033a56 */

void FUN_ram_80033a56(void)

{
  gp = 0x80b00;
  if ((DAT_csreg_07ca & 1) == 0) {
    DAT_csreg_07ca = DAT_csreg_07ca | 0x301;
  }
  return;
}



/* ram:80033a68 FUN_ram_80033a68 */

void FUN_ram_80033a68(void)

{
  gp = 0x80b00;
  if ((DAT_csreg_07ca & 1) != 0) {
    DAT_csreg_07ca = DAT_csreg_07ca & 0xfffffffe;
  }
  return;
}



/* ram:80033a78 FUN_ram_80033a78 */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void FUN_ram_80033a78(void)

{
  gp = 0x80b00;
  _DAT_csreg_07cc = 0x17;
  return;
}



/* ram:80033a80 FUN_ram_80033a80 */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void FUN_ram_80033a80(void)

{
  gp = 0x80b00;
  _DAT_csreg_07cc = 6;
  return;
}



/* ram:800343f6 FUN_ram_800343f6 */

undefined4 FUN_ram_800343f6(int param_1,uint param_2)

{
  undefined4 uVar1;
  int extraout_a1;
  int extraout_a5;
  int iVar2;
  uint uVar3;
  uint uVar4;
  undefined8 uVar5;
  undefined8 uVar6;
  
  gp = 0x80b00;
  if (param_1 == 0) {
    return 0;
  }
  if (param_2 < 2) {
    FUN_ram_80024bf4(0);
    iVar2 = extraout_a5 + extraout_a1 * 0x80;
    uVar3 = *(uint *)(iVar2 + 0x80);
    uVar4 = *(uint *)(iVar2 + 0x88);
    uVar5 = FUN_ram_80023bac(*(uint *)(iVar2 + 0x84) & 0x3fffffff);
    uVar6 = FUN_ram_80023bac(uVar4 & 0x3fffffff);
    uVar5 = FUN_ram_80022954((int)uVar5,(int)((ulonglong)uVar5 >> 0x20),(int)uVar6,
                             (int)((ulonglong)uVar6 >> 0x20));
    uVar6 = FUN_ram_80023bac(uVar3 & 0x7f);
    uVar5 = FUN_ram_80022362((int)uVar5,(int)((ulonglong)uVar5 >> 0x20),(int)uVar6,
                             (int)((ulonglong)uVar6 >> 0x20));
    FUN_ram_80022fca((int)uVar5,(int)((ulonglong)uVar5 >> 0x20),DAT_ram_8003c810,DAT_ram_8003c814);
    uVar1 = FUN_ram_80023ae0();
    return uVar1;
  }
  return 0;
}



/* ram:80034470 FUN_ram_80034470 */

undefined4 FUN_ram_80034470(int param_1,uint param_2)

{
  undefined4 uVar1;
  int extraout_a2;
  uint uVar2;
  undefined8 uVar3;
  undefined8 uVar4;
  
  gp = 0x80b00;
  if ((param_1 != 0) && (param_2 < 2)) {
    uVar3 = FUN_ram_80024c0e();
    uVar2 = *(uint *)((int)uVar3 + ((int)((ulonglong)uVar3 >> 0x20) * 0x20 + extraout_a2 + 0x30) * 4
                     );
    FUN_ram_800343f6();
    uVar3 = FUN_ram_80023bac();
    uVar4 = FUN_ram_80023bac(uVar2 & 0x3f);
    uVar4 = FUN_ram_80022954((int)uVar4,(int)((ulonglong)uVar4 >> 0x20),DAT_ram_8003c818,
                             DAT_ram_8003c81c);
    uVar4 = FUN_ram_80022362((int)uVar4,(int)((ulonglong)uVar4 >> 0x20),DAT_ram_8003c7a0,
                             DAT_ram_8003c7a4);
    FUN_ram_80022954((int)uVar3,(int)((ulonglong)uVar3 >> 0x20),(int)uVar4,
                     (int)((ulonglong)uVar4 >> 0x20));
    uVar1 = FUN_ram_80023ae0();
    return uVar1;
  }
  return 0;
}



/* ram:80034882 FUN_ram_80034882 */

undefined4 FUN_ram_80034882(int param_1,undefined4 param_2)

{
  int iVar1;
  
  gp = 0x80b00;
  iVar1 = 0;
  while ((*(uint *)(param_1 + 0x34) & 0x20) == 0) {
    if (iVar1 == 0x1389) {
      gp = 0x80b00;
      return 3;
    }
    iVar1 = iVar1 + 1;
  }
  if (iVar1 == 0x1389) {
    return 3;
  }
  *(undefined4 *)(param_1 + 0x20) = param_2;
  return 0;
}



/* ram:800348ac FUN_ram_800348ac */

undefined4 FUN_ram_800348ac(int param_1,byte *param_2)

{
  byte bVar1;
  uint uVar2;
  
  gp = 0x80b00;
  bVar1 = *param_2;
  *(uint *)(param_1 + 4) = *(uint *)(param_1 + 4) & 0xfffffc00;
  *(uint *)(param_1 + 4) =
       (*(uint *)(param_2 + 4) & 1) << 9 | (uint)bVar1 << 8 | (uint)param_2[8] |
       *(uint *)(param_1 + 4);
  if (param_2[1] == 0) {
    uVar2 = *(uint *)(param_1 + 0x24) & 0x7fffffff;
  }
  else {
    uVar2 = *(uint *)(param_1 + 0x24) | 0x80000000;
  }
  *(uint *)(param_1 + 0x24) = uVar2;
  return 0;
}



/* ram:80034bea FUN_ram_80034bea */

void FUN_ram_80034bea(int param_1,byte *param_2)

{
  uint uVar1;
  uint uVar2;
  
  gp = 0x80b00;
  uVar1 = (uint)(param_2[1] >> 7);
  param_1 = param_1 + (param_2[1] & 0xf) * 4;
  uVar2 = 0xfffffff3;
  if (uVar1 != 0) {
    uVar2 = 0xfff3ffff;
  }
  *(uint *)(param_1 + 0x1c0) =
       ((uint)*param_2 << 2 | 0xc0) << (uVar1 << 4) | *(uint *)(param_1 + 0x1c0) & uVar2;
  return;
}



/* ram:80034c20 FUN_ram_80034c20 */

void FUN_ram_80034c20(int param_1,uint param_2)

{
  gp = 0x80b00;
  *(int *)(param_1 + 0x1b0) = 1 << ((param_2 & 1) * 0x10 + (param_2 >> 1) & 0x1f);
  return;
}



/* ram:80034cfe FUN_ram_80034cfe */

undefined4 FUN_ram_80034cfe(uint param_1)

{
  int iVar1;
  undefined4 uVar2;
  
  gp = 0x80b00;
  if (param_1 < 8) {
    iVar1 = FUN_ram_80024c0e();
                    /* WARNING: Could not recover jumptable at 0x80034d16. Too many branches */
                    /* WARNING: Treating indirect jump as call */
    uVar2 = (*(code *)(&PTR_LAB_ram_80034d18_ram_8003b2ac)[iVar1])();
    return uVar2;
  }
  return 0;
}



/* ram:80034d50 FUN_ram_80034d50 */

uint FUN_ram_80034d50(byte param_1)

{
  uint uVar1;
  int iVar2;
  uint uVar3;
  
  gp = 0x80b00;
  if (param_1 < 0x28) {
    iVar2 = FUN_ram_80024c0e();
    uVar1 = *(uint *)(iVar2 * 4 + -0xbffe7fc);
    uVar3 = FUN_ram_80034cfe(*(uint *)(iVar2 * 4 + -0xbffe7fc) >> 8 & 7);
    return uVar3 / ((uVar1 & 0xff) + 1);
  }
  return 0;
}



/* ram:80034d8a FUN_ram_80034d8a */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

uint FUN_ram_80034d8a(void)

{
  uint uVar1;
  uint uVar2;
  
  gp = 0x80b00;
  FUN_ram_80024c0e();
  uVar1 = _DAT_ram_f4001800 & 0xff;
  uVar2 = FUN_ram_80034cfe(_DAT_ram_f4001800 >> 8 & 7);
  return uVar2 / (uVar1 + 1);
}



/* ram:80034db0 FUN_ram_80034db0 */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

uint FUN_ram_80034db0(void)

{
  uint uVar1;
  uint uVar2;
  
  gp = 0x80b00;
  FUN_ram_80024c0e();
  uVar1 = _DAT_ram_f4001800;
  uVar2 = FUN_ram_80034d8a();
  return uVar2 / ((uVar1 >> 0x10 & 0xf) + 1);
}



/* ram:80034fd8 FUN_ram_80034fd8 */

void FUN_ram_80034fd8(void)

{
  gp = 0x80b00;
  FUN_ram_80024c0e();
  DAT_ram_0008d304 = FUN_ram_80034d8a();
  return;
}



/* ram:8003503e FUN_ram_8003503e */

undefined4 FUN_ram_8003503e(int param_1,uint param_2,uint param_3,int param_4)

{
  gp = 0x80b00;
  if ((param_2 < 0x24) && (param_3 < 8)) {
    param_1 = param_1 + param_2 * 4;
    *(uint *)(param_1 + 0x1804) =
         param_4 - 1U & 0xff | param_3 << 8 | *(uint *)(param_1 + 0x1804) & 0xfffff800;
    do {
    } while ((*(uint *)(param_1 + 0x1804) & 0x40000000) != 0);
    return 0;
  }
  return 2;
}



/* ram:80035082 FUN_ram_80035082 */

undefined4 FUN_ram_80035082(undefined4 param_1,uint param_2)

{
  int iVar1;
  uint uVar2;
  uint extraout_a2;
  int extraout_a3;
  uint uVar3;
  undefined8 uVar4;
  
  gp = 0x80b00;
  if (7 < param_2) {
    return 2;
  }
  uVar4 = FUN_ram_80024c0e();
  iVar1 = (int)uVar4;
  uVar3 = (extraout_a3 + -1) * 0x10000 & 0xf0000;
  uVar2 = (int)((ulonglong)uVar4 >> 0x20) << 8;
  if ((*(uint *)(iVar1 + 0x1800) & 0xff) + 1 == extraout_a2) {
    *(uint *)(iVar1 + 0x1800) = extraout_a2 & 0xff | uVar3 | uVar2;
    do {
    } while (*(int *)(iVar1 + 0x1800) < 0);
  }
  *(uint *)(iVar1 + 0x1800) = extraout_a2 - 1 & 0xff | uVar3 | uVar2;
  do {
  } while (*(int *)(iVar1 + 0x1800) < 0);
  FUN_ram_80034fd8();
  return 0;
}



/* ram:800350ea FUN_ram_800350ea */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void FUN_ram_800350ea(void)

{
  gp = 0x80b00;
  mcounteren = mcounteren | 1;
  mstatus = mstatus & 0xfffffff7;
  _mie = _mie & 0xfffff7ff;
  _DAT_ram_e4000000 = 3;
  _mie = _mie | 0x800;
  mstatus = mstatus | 8;
  return;
}



/* ram:80035122 FUN_ram_80035122 */

void FUN_ram_80035122(void)

{
  undefined4 *puVar1;
  code *pcVar2;
  int iVar3;
  
  gp = 0x80b00;
  FUN_ram_80024c0e();
  puVar1 = &DAT_ram_00080590;
  for (iVar3 = 0; iVar3 != 0; iVar3 = iVar3 + 1) {
    pcVar2 = (code *)*puVar1;
    puVar1 = puVar1 + 1;
    (*pcVar2)();
  }
  puVar1 = &DAT_ram_00080590;
  for (iVar3 = 0; iVar3 != 0; iVar3 = iVar3 + 1) {
    pcVar2 = (code *)*puVar1;
    puVar1 = puVar1 + 1;
    (*pcVar2)();
  }
  return;
}



/* ram:8003516a FUN_ram_8003516a */

/* WARNING: Globals starting with '_' overlap smaller symbols at the same address */

void FUN_ram_8003516a(void)

{
  int iVar1;
  
  gp = 0x80b00;
  _mie = _mie & 0xfffff7ff;
  _DAT_ram_e4200000 = 0;
  iVar1 = 0;
  do {
    _DAT_ram_e4200004 = iVar1;
    iVar1 = iVar1 + 1;
  } while (iVar1 != 0x80);
  _DAT_ram_e4002000 = 0;
  _DAT_ram_e4002004 = 0;
  _DAT_ram_e4002008 = 0;
  _DAT_ram_e400200c = 0;
  return;
}



/* ram:800351ae FUN_ram_800351ae */

void FUN_ram_800351ae(void)

{
  gp = 0x80b00;
  FUN_ram_80024c0e();
  FUN_ram_80024c7a(0,&DAT_ram_8002104a,0xed8);
  FUN_ram_80024cb6(&DAT_ram_00080590,0,0xcda8);
  FUN_ram_80024cb6(&DAT_ram_00090bfc,0,0);
  FUN_ram_80024cb6(&DAT_ram_00090c00,0,0);
  FUN_ram_80024c7a(&DAT_ram_00080300,&DAT_ram_8003c9e8,0x290);
  FUN_ram_80024c7a(0xed8,&LAB_ram_8003cc78,0x160);
  FUN_ram_80024c7a(&DAT_ram_0008d338,0x8003cdd8,0);
  FUN_ram_80024c7a(&DAT_ram_0008d338,0x8003cdd8,0);
  FUN_ram_80024c7a(&DAT_ram_00090c00,0x8003cdd8,0);
  return;
}



/* ram:800352d6 FUN_ram_800352d6 */

void FUN_ram_800352d6(void)

{
  gp = 0x80b00;
  FUN_ram_80024c0e();
  fence.i();
  FUN_ram_800350ea();
  FUN_ram_80031632();
  return;
}



/* ram:800352ec FUN_ram_800352ec */

void FUN_ram_800352ec(void)

{
  gp = 0x80b00;
  return;
}



/* ram:800352ee FUN_ram_800352ee */

void FUN_ram_800352ee(void)

{
  gp = 0x80b00;
  return;
}



/* ram:800352f0 FUN_ram_800352f0 */

undefined4 FUN_ram_800352f0(void)

{
  gp = 0x80b00;
  return 0xffffffff;
}



/* ram:800352f4 FUN_ram_800352f4 */

undefined4 FUN_ram_800352f4(void)

{
  gp = 0x80b00;
  return 1;
}



/* ram:800352f8 FUN_ram_800352f8 */

undefined4 FUN_ram_800352f8(void)

{
  gp = 0x80b00;
  return 1;
}



/* ram:800352fc FUN_ram_800352fc */

undefined4 FUN_ram_800352fc(void)

{
  gp = 0x80b00;
  return 0xffffffff;
}



/* ram:80035300 FUN_ram_80035300 */

undefined4 FUN_ram_80035300(void)

{
  gp = 0x80b00;
  return 0;
}



/* ram:80035304 FUN_ram_80035304 */

undefined4 FUN_ram_80035304(void)

{
  gp = 0x80b00;
  return 1;
}



/* ram:80035308 FUN_ram_80035308 */

undefined4 FUN_ram_80035308(void)

{
  gp = 0x80b00;
  return 0;
}



/* ram:8003530c FUN_ram_8003530c */

void FUN_ram_8003530c(void)

{
  char cVar1;
  undefined2 *puVar2;
  undefined2 *puVar3;
  
  gp = 0x80b00;
  puVar2 = &DAT_ram_00084edc;
  do {
    cVar1 = '\x15';
    puVar3 = puVar2;
    do {
      cVar1 = cVar1 + -1;
      *(undefined1 *)(puVar3 + 8) = 0;
      puVar3[9] = &DAT_csreg_07d0;
      puVar3[10] = 500;
      puVar3[0xb] = 300;
      puVar3[0xc] = 300;
      puVar3[0xd] = 200;
      puVar3[0xe] = 200;
      puVar3 = puVar3 + 0x17;
    } while (cVar1 != '\0');
    puVar2 = puVar2 + 0x1e3;
  } while (puVar2 != &DAT_ram_00086580);
  return;
}



/* ram:80035758 FUN_ram_80035758 */

void FUN_ram_80035758(int param_1)

{
  gp = 0x80b00;
  if (*(char *)(param_1 + 9) == '\x01') {
    DAT_ram_00082b5d = 0;
    DAT_ram_0008d284 = DAT_ram_0008d284 | 8;
    DAT_ram_0008d278 = DAT_ram_0008d278 | 2;
    FUN_ram_8002e664();
    return;
  }
  return;
}



/* ram:800357e2 FUN_ram_800357e2 */

uint FUN_ram_800357e2(uint param_1)

{
  uint uVar1;
  undefined4 uStack_18;
  undefined4 uStack_14;
  
  gp = 0x80b00;
  if ((param_1 & 0x7fffffff) < 0x3f490fd9) {
    uVar1 = FUN_ram_80036e92(param_1,0,0);
    return uVar1;
  }
  if ((param_1 & 0x7fffffff) < 0x7f800000) {
    uVar1 = FUN_ram_8003618a(param_1,&uStack_18);
    uVar1 = uVar1 & 3;
    if (uVar1 == 1) {
      uVar1 = FUN_ram_80036712(uStack_18,uStack_14);
    }
    else {
      if (uVar1 == 2) {
        uVar1 = FUN_ram_80036e92(uStack_18,uStack_14,1);
      }
      else {
        if (uVar1 == 0) {
          uVar1 = FUN_ram_80036e92(uStack_18,uStack_14,1);
          gp = 0x80b00;
          return uVar1;
        }
        uVar1 = FUN_ram_80036712(uStack_18,uStack_14);
      }
      uVar1 = uVar1 ^ 0x80000000;
    }
  }
  else {
    uVar1 = FUN_ram_800244d6(param_1,param_1);
  }
  return uVar1;
}



/* ram:8003585e FUN_ram_8003585e */

undefined4 FUN_ram_8003585e(undefined4 param_1,undefined4 param_2)

{
  undefined4 uVar1;
  int iVar2;
  undefined4 *puVar3;
  undefined4 uVar4;
  
  gp = 0x80b00;
  uVar1 = FUN_ram_800359c0();
  iVar2 = FUN_ram_800247f8(param_2,param_2);
  if (iVar2 != 0) {
    gp = 0x80b00;
    return uVar1;
  }
  iVar2 = FUN_ram_8002415c(param_1,0);
  if (iVar2 == 0) {
    iVar2 = FUN_ram_8002415c(param_2,0);
    if (iVar2 == 0) {
      gp = 0x80b00;
      return DAT_ram_8003c5f8;
    }
    iVar2 = FUN_ram_80037006(param_2);
    if (iVar2 == 0) {
      gp = 0x80b00;
      return uVar1;
    }
    iVar2 = FUN_ram_80024226(param_2,0);
    if (-1 < iVar2) {
      gp = 0x80b00;
      return uVar1;
    }
  }
  else {
    iVar2 = FUN_ram_80037006(uVar1);
    if (((iVar2 == 0) && (iVar2 = FUN_ram_80037006(param_1), iVar2 != 0)) &&
       (iVar2 = FUN_ram_80037006(param_2), iVar2 != 0)) {
      iVar2 = FUN_ram_800247f8(uVar1,uVar1);
      if (iVar2 != 0) {
        puVar3 = (undefined4 *)FUN_ram_800371e4();
        uVar4 = 0x21;
        goto LAB_ram_800358dc;
      }
    }
    else {
      iVar2 = FUN_ram_8002415c(uVar1,0);
      if (iVar2 != 0) {
        gp = 0x80b00;
        return uVar1;
      }
      iVar2 = FUN_ram_80037006(param_1);
      if (iVar2 == 0) {
        gp = 0x80b00;
        return uVar1;
      }
      iVar2 = FUN_ram_80037006(param_2);
      if (iVar2 == 0) {
        gp = 0x80b00;
        return uVar1;
      }
    }
  }
  puVar3 = (undefined4 *)FUN_ram_800371e4();
  uVar4 = 0x22;
LAB_ram_800358dc:
  *puVar3 = uVar4;
  return uVar1;
}



/* ram:80035914 FUN_ram_80035914 */

undefined4 FUN_ram_80035914(undefined4 param_1)

{
  undefined4 uVar1;
  int iVar2;
  undefined4 *puVar3;
  
  gp = 0x80b00;
  uVar1 = FUN_ram_800364da();
  iVar2 = FUN_ram_800247f8(param_1,param_1);
  if ((iVar2 == 0) && (iVar2 = FUN_ram_80024226(param_1,0), iVar2 < 0)) {
    puVar3 = (undefined4 *)FUN_ram_800371e4();
    *puVar3 = 0x21;
    uVar1 = FUN_ram_80023f10(0);
  }
  return uVar1;
}



/* ram:8003595e FUN_ram_8003595e */

undefined8 FUN_ram_8003595e(undefined4 param_1,undefined4 param_2)

{
  int iVar1;
  undefined4 *puVar2;
  undefined8 uVar3;
  
  gp = 0x80b00;
  uVar3 = FUN_ram_8003659a();
  iVar1 = FUN_ram_80023a44(param_1,param_2,param_1,param_2);
  if ((iVar1 == 0) && (iVar1 = FUN_ram_80022f30(param_1,param_2,0,0), iVar1 < 0)) {
    puVar2 = (undefined4 *)FUN_ram_800371e4();
    *puVar2 = 0x21;
    uVar3 = FUN_ram_80022954(0,0);
  }
  return uVar3;
}



/* ram:800359c0 FUN_ram_800359c0 */

uint FUN_ram_800359c0(uint param_1,uint param_2)

{
  int iVar1;
  bool bVar2;
  uint uVar3;
  undefined4 uVar4;
  undefined4 uVar5;
  undefined4 uVar6;
  undefined4 uVar7;
  undefined4 uVar8;
  int iVar9;
  uint uVar10;
  uint uVar11;
  int iVar12;
  int iVar13;
  uint uVar14;
  
  gp = 0x80b00;
  uVar14 = param_2 & 0x7fffffff;
  uVar3 = param_1;
  if (uVar14 != 0) {
    uVar3 = param_1 & 0x7fffffff;
    if ((uVar3 < 0x7f800001) && (uVar14 < 0x7f800001)) {
      if ((int)param_1 < 0) {
        if (uVar14 < 0x4b800000) {
          if (0x3f7fffff < uVar14) {
            uVar11 = 0x96 - ((int)uVar14 >> 0x17);
            uVar10 = (int)uVar14 >> (uVar11 & 0x1f);
            iVar1 = 0;
            if (uVar10 << (uVar11 & 0x1f) == uVar14) {
              iVar1 = 2 - (uVar10 & 1);
            }
            goto LAB_ram_80035a62;
          }
          iVar1 = 0;
          goto LAB_ram_80035ace;
        }
        iVar1 = 2;
        if (uVar14 == 0x7f800000) goto LAB_ram_80035a84;
      }
      else {
        iVar1 = 0;
        if (uVar14 == 0x7f800000) {
LAB_ram_80035a84:
          if (uVar3 == 0x3f800000) {
            gp = 0x80b00;
            return DAT_ram_8003c5f8;
          }
          if (0x3f800000 < uVar3) {
            if (-1 < (int)param_2) {
              gp = 0x80b00;
              return param_2;
            }
            gp = 0x80b00;
            return 0;
          }
          if (-1 < (int)param_2) {
            gp = 0x80b00;
            return 0;
          }
          gp = 0x80b00;
          return param_2 ^ 0x80000000;
        }
LAB_ram_80035a62:
        if (uVar14 == 0x3f800000) {
          uVar3 = DAT_ram_8003c5f8;
          if (-1 < (int)param_2) {
            gp = 0x80b00;
            return param_1;
          }
          goto LAB_ram_80035a78;
        }
LAB_ram_80035ace:
        uVar10 = param_1;
        if (param_2 == 0x40000000) goto LAB_ram_80035ada;
        if ((param_2 == 0x3f000000) && (-1 < (int)param_1)) {
          uVar3 = FUN_ram_800364da(param_1);
          return uVar3;
        }
      }
      uVar10 = FUN_ram_80037000(param_1);
      if (((param_1 & 0x3fffffff) == 0x3f800000) || (uVar3 == 0)) {
        if ((int)param_2 < 0) {
          uVar10 = FUN_ram_80023f10(DAT_ram_8003c5f8);
        }
        if (-1 < (int)param_1) {
          gp = 0x80b00;
          return uVar10;
        }
        param_1 = uVar10;
        if (uVar3 != 0x3f800000 || iVar1 != 0) {
          if (iVar1 != 1) {
            gp = 0x80b00;
            return uVar10;
          }
          gp = 0x80b00;
          return uVar10 ^ 0x80000000;
        }
      }
      else if (iVar1 != 0 || -1 < (int)param_1) {
        if (0x4d000000 < uVar14) {
          if (uVar3 < 0x3f7ffff4) {
            if (-1 < (int)param_2) {
LAB_ram_80035b74:
              bVar2 = false;
              goto LAB_ram_80035b76;
            }
          }
          else {
            if (uVar3 < 0x3f800008) {
              uVar4 = FUN_ram_800244d6(uVar10,DAT_ram_8003c5f8);
              uVar5 = FUN_ram_8002429c(uVar4,DAT_ram_8003c6d0);
              uVar6 = FUN_ram_8002429c(uVar4,DAT_ram_8003c6d4);
              uVar7 = FUN_ram_8002429c(uVar4,DAT_ram_8003c6d8);
              uVar7 = FUN_ram_800244d6(DAT_ram_8003c6dc,uVar7);
              uVar7 = FUN_ram_8002429c(uVar7,uVar4);
              uVar7 = FUN_ram_800244d6(DAT_ram_8003c618,uVar7);
              uVar4 = FUN_ram_8002429c(uVar4,uVar4);
              uVar4 = FUN_ram_8002429c(uVar7,uVar4);
              uVar4 = FUN_ram_8002429c(uVar4,DAT_ram_8003c6e0);
              uVar6 = FUN_ram_800244d6(uVar6,uVar4);
              uVar3 = FUN_ram_80023bfa(uVar5,uVar6);
              uVar3 = uVar3 & 0xfffff000;
              uVar4 = FUN_ram_800244d6(uVar3,uVar5);
              goto LAB_ram_80035c32;
            }
            if ((int)param_2 < 1) goto LAB_ram_80035b74;
          }
          bVar2 = false;
          goto LAB_ram_80035b46;
        }
        iVar9 = 0;
        if ((param_1 >> 0x17 & 0xff) == 0) {
          uVar3 = FUN_ram_8002429c(uVar10,DAT_ram_8003c6e4);
          iVar9 = -0x18;
        }
        iVar9 = ((int)uVar3 >> 0x17) + -0x7f + iVar9;
        uVar3 = uVar3 & 0x7fffff;
        uVar14 = uVar3 | 0x3f800000;
        iVar12 = 0;
        if ((0x1cc471 < uVar3) && (iVar12 = 1, 0x5db3d6 < uVar3)) {
          iVar9 = iVar9 + 1;
          uVar14 = uVar14 - 0x800000;
          iVar12 = 0;
        }
        uVar7 = (&DAT_ram_8003c898)[iVar12];
        uVar4 = FUN_ram_800244d6(uVar14,uVar7);
        uVar5 = FUN_ram_80023bfa(uVar7,uVar14);
        uVar5 = FUN_ram_80023f10(DAT_ram_8003c5f8,uVar5);
        uVar10 = FUN_ram_8002429c(uVar4,uVar5);
        uVar11 = uVar10 & 0xfffff000;
        iVar13 = ((int)uVar14 >> 1 | 0x20000000U) + 0x40000 + iVar12 * 0x200000;
        uVar6 = FUN_ram_8002429c(uVar11,iVar13);
        uVar4 = FUN_ram_800244d6(uVar4,uVar6);
        uVar6 = FUN_ram_800244d6(iVar13,uVar7);
        uVar6 = FUN_ram_800244d6(uVar14,uVar6);
        uVar6 = FUN_ram_8002429c(uVar6,uVar11);
        uVar4 = FUN_ram_800244d6(uVar4,uVar6);
        uVar4 = FUN_ram_8002429c(uVar4,uVar5);
        uVar5 = FUN_ram_8002429c(uVar10,uVar10);
        uVar6 = FUN_ram_8002429c(uVar5,DAT_ram_8003c6e8);
        uVar6 = FUN_ram_80023bfa(uVar6,DAT_ram_8003c6ec);
        uVar6 = FUN_ram_8002429c(uVar6,uVar5);
        uVar6 = FUN_ram_80023bfa(uVar6,DAT_ram_8003c6f0);
        uVar6 = FUN_ram_8002429c(uVar6,uVar5);
        uVar6 = FUN_ram_80023bfa(uVar6,DAT_ram_8003c6dc);
        uVar6 = FUN_ram_8002429c(uVar6,uVar5);
        uVar6 = FUN_ram_80023bfa(uVar6,DAT_ram_8003c6f4);
        uVar6 = FUN_ram_8002429c(uVar6,uVar5);
        uVar6 = FUN_ram_80023bfa(uVar6,DAT_ram_8003c6f8);
        uVar5 = FUN_ram_8002429c(uVar5,uVar5);
        uVar5 = FUN_ram_8002429c(uVar6,uVar5);
        uVar6 = FUN_ram_80023bfa(uVar10,uVar11);
        uVar6 = FUN_ram_8002429c(uVar6,uVar4);
        uVar5 = FUN_ram_80023bfa(uVar6,uVar5);
        uVar6 = FUN_ram_8002429c(uVar11);
        uVar7 = FUN_ram_80023bfa(uVar6,DAT_ram_8003c658);
        uVar3 = FUN_ram_80023bfa(uVar7,uVar5);
        uVar3 = uVar3 & 0xfffff000;
        uVar7 = FUN_ram_8002429c(uVar11,uVar3);
        uVar8 = FUN_ram_800244d6(uVar3,DAT_ram_8003c658);
        uVar6 = FUN_ram_800244d6(uVar8,uVar6);
        uVar5 = FUN_ram_800244d6(uVar5,uVar6);
        uVar5 = FUN_ram_8002429c(uVar5,uVar10);
        uVar4 = FUN_ram_8002429c(uVar4,uVar3);
        uVar4 = FUN_ram_80023bfa(uVar5,uVar4);
        uVar3 = FUN_ram_80023bfa(uVar7,uVar4);
        uVar3 = uVar3 & 0xfffff000;
        uVar5 = FUN_ram_8002429c(uVar3,DAT_ram_8003c6fc);
        uVar6 = FUN_ram_800244d6(uVar3,uVar7);
        uVar4 = FUN_ram_800244d6(uVar4,uVar6);
        uVar4 = FUN_ram_8002429c(uVar4,DAT_ram_8003c700);
        uVar6 = FUN_ram_8002429c(uVar3,DAT_ram_8003c704);
        uVar4 = FUN_ram_80023bfa(uVar4,uVar6);
        uVar6 = FUN_ram_80023bfa(uVar4,(&DAT_ram_8003c888)[iVar12]);
        uVar4 = FUN_ram_800248e2(iVar9);
        uVar8 = (&DAT_ram_8003c890)[iVar12];
        uVar7 = FUN_ram_80023bfa(uVar5,uVar6);
        uVar7 = FUN_ram_80023bfa(uVar7,uVar8);
        uVar3 = FUN_ram_80023bfa(uVar7,uVar4);
        uVar3 = uVar3 & 0xfffff000;
        uVar4 = FUN_ram_800244d6(uVar3,uVar4);
        uVar4 = FUN_ram_800244d6(uVar4,uVar8);
        uVar4 = FUN_ram_800244d6(uVar4,uVar5);
LAB_ram_80035c32:
        uVar4 = FUN_ram_800244d6(uVar6,uVar4);
        uVar10 = DAT_ram_8003c6cc;
        if (iVar1 != 1 || -1 < (int)param_1) {
          uVar10 = DAT_ram_8003c5f8;
        }
        uVar5 = FUN_ram_800244d6(param_2,param_2 & 0xfffff000);
        uVar5 = FUN_ram_8002429c(uVar5,uVar3);
        uVar4 = FUN_ram_8002429c(uVar4,param_2);
        uVar5 = FUN_ram_80023bfa(uVar5,uVar4);
        uVar4 = FUN_ram_8002429c(uVar3,param_2 & 0xfffff000);
        uVar3 = FUN_ram_80023bfa(uVar5,uVar4);
        uVar14 = uVar3 & 0x7fffffff;
        if ((int)uVar3 < 1) {
          if (uVar14 < 0x43160001) {
            if (uVar14 != 0x43160000) goto LAB_ram_80035f9c;
            uVar6 = FUN_ram_800244d6(uVar3,uVar4);
            iVar1 = FUN_ram_800241b0(uVar6,uVar5);
            if (iVar1 < 0) goto LAB_ram_80035f68;
          }
          iVar1 = FUN_ram_80024226(uVar10,0);
          bVar2 = iVar1 < 0;
LAB_ram_80035b76:
          uVar3 = FUN_ram_80036fe8(bVar2);
          return uVar3;
        }
        if (0x43000000 < uVar14) {
LAB_ram_80035c9a:
          iVar1 = FUN_ram_80024226(uVar10,0);
          bVar2 = iVar1 < 0;
LAB_ram_80035b46:
          uVar3 = FUN_ram_80036ff4(bVar2);
          return uVar3;
        }
        if (uVar14 == 0x43000000) {
          uVar6 = FUN_ram_80023bfa(uVar5,DAT_ram_8003c708);
          uVar7 = FUN_ram_800244d6(uVar3,uVar4);
          iVar1 = FUN_ram_800241b0(uVar6,uVar7);
          if (0 < iVar1) goto LAB_ram_80035c9a;
LAB_ram_80035f68:
          iVar1 = 0x86;
LAB_ram_80035fa8:
          uVar11 = (0x800000 >> (iVar1 - 0x7eU & 0x1f)) + uVar3;
          uVar14 = ((int)uVar11 >> 0x17 & 0xffU) - 0x7f;
          iVar1 = (int)(uVar11 & 0x7fffff | 0x800000) >> (0x17 - uVar14 & 0x1f);
          if ((int)uVar3 < 0) {
            iVar1 = -iVar1;
          }
          uVar4 = FUN_ram_800244d6(uVar4,-0x800000 >> (uVar14 & 0x1f) & uVar11);
        }
        else {
LAB_ram_80035f9c:
          iVar1 = 0;
          if (0x3f000000 < uVar14) {
            iVar1 = (int)uVar14 >> 0x17;
            goto LAB_ram_80035fa8;
          }
        }
        uVar3 = FUN_ram_80023bfa(uVar4,uVar5);
        uVar3 = uVar3 & 0xfffff000;
        uVar6 = FUN_ram_8002429c(uVar3,DAT_ram_8003c70c);
        uVar4 = FUN_ram_800244d6(uVar3,uVar4);
        uVar4 = FUN_ram_800244d6(uVar5,uVar4);
        uVar4 = FUN_ram_8002429c(uVar4,DAT_ram_8003c710);
        uVar5 = FUN_ram_8002429c(uVar3,DAT_ram_8003c714);
        uVar4 = FUN_ram_80023bfa(uVar4,uVar5);
        uVar5 = FUN_ram_80023bfa(uVar6,uVar4);
        uVar6 = FUN_ram_800244d6(uVar5,uVar6);
        uVar4 = FUN_ram_800244d6(uVar4,uVar6);
        uVar6 = FUN_ram_8002429c(uVar5,uVar5);
        uVar7 = FUN_ram_8002429c(uVar6,DAT_ram_8003c718);
        uVar7 = FUN_ram_800244d6(uVar7,DAT_ram_8003c71c);
        uVar7 = FUN_ram_8002429c(uVar7,uVar6);
        uVar7 = FUN_ram_80023bfa(uVar7,DAT_ram_8003c720);
        uVar7 = FUN_ram_8002429c(uVar7,uVar6);
        uVar7 = FUN_ram_800244d6(uVar7,DAT_ram_8003c724);
        uVar7 = FUN_ram_8002429c(uVar7,uVar6);
        uVar7 = FUN_ram_80023bfa(uVar7,DAT_ram_8003c728);
        uVar6 = FUN_ram_8002429c(uVar7,uVar6);
        uVar6 = FUN_ram_800244d6(uVar5,uVar6);
        uVar7 = FUN_ram_8002429c(uVar5,uVar6);
        uVar6 = FUN_ram_800244d6(uVar6,DAT_ram_8003c72c);
        uVar6 = FUN_ram_80023f10(uVar7,uVar6);
        uVar7 = FUN_ram_8002429c(uVar5,uVar4);
        uVar4 = FUN_ram_80023bfa(uVar7,uVar4);
        uVar4 = FUN_ram_800244d6(uVar6,uVar4);
        uVar4 = FUN_ram_800244d6(uVar4,uVar5);
        iVar9 = FUN_ram_800244d6(DAT_ram_8003c5f8,uVar4);
        param_1 = iVar1 * 0x800000 + iVar9;
        if ((int)param_1 >> 0x17 < 1) {
          param_1 = FUN_ram_800370c8(iVar9,iVar1);
        }
LAB_ram_80035ada:
        uVar3 = FUN_ram_8002429c(param_1,uVar10);
        gp = 0x80b00;
        return uVar3;
      }
      param_1 = FUN_ram_800244d6(param_1);
      uVar3 = param_1;
LAB_ram_80035a78:
      uVar3 = FUN_ram_80023f10(uVar3,param_1);
      gp = 0x80b00;
      return uVar3;
    }
    uVar3 = param_2;
    if (param_1 != 0x3f800000) goto LAB_ram_800359fe;
  }
  if ((uVar3 ^ 0x400000) << 1 < 0xff800001) {
    gp = 0x80b00;
    return DAT_ram_8003c5f8;
  }
LAB_ram_800359fe:
  uVar3 = FUN_ram_80023bfa(param_1,param_2);
  return uVar3;
}



/* ram:8003618a FUN_ram_8003618a */

int FUN_ram_8003618a(uint param_1,uint *param_2)

{
  uint uVar1;
  undefined4 uVar2;
  undefined4 uVar3;
  uint uVar4;
  int iVar5;
  undefined4 uVar6;
  undefined4 uVar7;
  char cVar8;
  int iVar9;
  undefined4 uStack_3c;
  undefined4 uStack_38;
  undefined4 uStack_34;
  
  gp = 0x80b00;
  uVar1 = param_1 & 0x7fffffff;
  if (uVar1 < 0x3f490fd9) {
    *param_2 = param_1;
    param_2[1] = 0;
    gp = 0x80b00;
    return 0;
  }
  if (uVar1 < 0x4016cbe4) {
    if ((int)param_1 < 1) {
      uVar2 = FUN_ram_80023bfa(param_1,DAT_ram_8003c730);
      if ((param_1 & 0x7ffffff0) == 0x3fc90fd0) {
        uVar2 = FUN_ram_80023bfa(uVar2,DAT_ram_8003c738);
        uVar1 = FUN_ram_80023bfa(uVar2,DAT_ram_8003c73c);
        uVar3 = FUN_ram_800244d6(uVar2,uVar1);
        uVar2 = DAT_ram_8003c73c;
      }
      else {
        uVar1 = FUN_ram_80023bfa(uVar2,DAT_ram_8003c734);
        uVar3 = FUN_ram_800244d6(uVar2,uVar1);
        uVar2 = DAT_ram_8003c734;
      }
      uVar4 = FUN_ram_80023bfa(uVar3,uVar2);
      param_2[1] = uVar4;
      *param_2 = uVar1;
      gp = 0x80b00;
      return -1;
    }
    uVar2 = FUN_ram_800244d6();
    if ((param_1 & 0x7ffffff0) == 0x3fc90fd0) {
      uVar2 = FUN_ram_800244d6(uVar2,DAT_ram_8003c738);
      uVar1 = FUN_ram_800244d6(uVar2,DAT_ram_8003c73c);
      uVar3 = FUN_ram_800244d6(uVar2,uVar1);
      uVar2 = DAT_ram_8003c73c;
    }
    else {
      uVar1 = FUN_ram_800244d6(uVar2,DAT_ram_8003c734);
      uVar3 = FUN_ram_800244d6(uVar2,uVar1);
      uVar2 = DAT_ram_8003c734;
    }
    uVar4 = FUN_ram_800244d6(uVar3,uVar2);
    param_2[1] = uVar4;
    *param_2 = uVar1;
    gp = 0x80b00;
    return 1;
  }
  iVar9 = (int)uVar1 >> 0x17;
  if (0x43490f80 < uVar1) {
    if (0x7f7fffff < uVar1) {
      uVar1 = FUN_ram_800244d6(param_1,param_1);
      param_2[1] = uVar1;
      *param_2 = uVar1;
      gp = 0x80b00;
      return 0;
    }
    iVar5 = uVar1 + (iVar9 + -0x86) * -0x800000;
    FUN_ram_8002482c(iVar5);
    uStack_3c = FUN_ram_800248e2();
    uVar2 = FUN_ram_800244d6(iVar5,uStack_3c);
    uVar2 = FUN_ram_8002429c(uVar2,DAT_ram_8003c63c);
    FUN_ram_8002482c();
    uVar3 = FUN_ram_800248e2();
    uStack_38 = uVar3;
    uVar2 = FUN_ram_800244d6(uVar2,uVar3);
    uStack_34 = FUN_ram_8002429c(uVar2,DAT_ram_8003c63c);
    iVar5 = FUN_ram_8002415c(uStack_34,0);
    cVar8 = '\x03';
    if (iVar5 == 0) {
      iVar5 = FUN_ram_8002415c(uVar3,0);
      cVar8 = (iVar5 != 0) + '\x01';
    }
    iVar5 = FUN_ram_8003684a(&uStack_3c,param_2,iVar9 + -0x86,cVar8,2,&DAT_ram_8003c1f0);
    if (-1 < (int)param_1) {
      gp = 0x80b00;
      return iVar5;
    }
    *param_2 = *param_2 ^ 0x80000000;
    param_2[1] = param_2[1] ^ 0x80000000;
    goto LAB_ram_800363e6;
  }
  uVar2 = FUN_ram_80037000();
  uVar3 = FUN_ram_8002429c(uVar2,DAT_ram_8003c740);
  FUN_ram_80023bfa(uVar3,DAT_ram_8003c618);
  iVar5 = FUN_ram_8002482c();
  uVar3 = FUN_ram_800248e2();
  uVar6 = FUN_ram_8002429c(uVar3,DAT_ram_8003c730);
  uVar2 = FUN_ram_800244d6(uVar2,uVar6);
  uVar6 = FUN_ram_8002429c(uVar3,DAT_ram_8003c734);
  if ((iVar5 < 0x20) && ((param_1 & 0x7fffff00) != *(uint *)(&DAT_ram_8003c170 + (iVar5 + -1) * 4)))
  {
LAB_ram_80036346:
    uVar1 = FUN_ram_800244d6(uVar2,uVar6);
    uVar7 = uVar2;
LAB_ram_80036364:
    *param_2 = uVar1;
  }
  else {
    uVar1 = FUN_ram_800244d6(uVar2,uVar6);
    uVar7 = uVar2;
    if ((int)(iVar9 - (uVar1 >> 0x17 & 0xff)) < 9) goto LAB_ram_80036364;
    uVar6 = FUN_ram_8002429c(uVar3,DAT_ram_8003c738);
    uVar7 = FUN_ram_800244d6(uVar2,uVar6);
    uVar2 = FUN_ram_800244d6(uVar2,uVar7);
    uVar2 = FUN_ram_800244d6(uVar2,uVar6);
    uVar6 = FUN_ram_8002429c(uVar3,DAT_ram_8003c73c);
    uVar6 = FUN_ram_800244d6(uVar6,uVar2);
    uVar1 = FUN_ram_800244d6(uVar7,uVar6);
    if (0x19 < (int)(iVar9 - (uVar1 >> 0x17 & 0xff))) {
      uVar6 = FUN_ram_8002429c(uVar3,DAT_ram_8003c744);
      uVar2 = FUN_ram_800244d6(uVar7,uVar6);
      uVar7 = FUN_ram_800244d6(uVar7,uVar2);
      uVar6 = FUN_ram_800244d6(uVar7,uVar6);
      uVar3 = FUN_ram_8002429c(uVar3,DAT_ram_8003c748);
      uVar6 = FUN_ram_800244d6(uVar3,uVar6);
      goto LAB_ram_80036346;
    }
    *param_2 = uVar1;
  }
  uVar1 = *param_2;
  uVar2 = FUN_ram_800244d6(uVar7,uVar1);
  uVar4 = FUN_ram_800244d6(uVar2,uVar6);
  param_2[1] = uVar4;
  if (-1 < (int)param_1) {
    gp = 0x80b00;
    return iVar5;
  }
  *param_2 = uVar1 ^ 0x80000000;
  param_2[1] = uVar4 ^ 0x80000000;
LAB_ram_800363e6:
  return -iVar5;
}



/* ram:800364da FUN_ram_800364da */

uint FUN_ram_800364da(uint param_1)

{
  int iVar1;
  undefined4 uVar2;
  int iVar3;
  int iVar4;
  uint uVar5;
  int iVar6;
  uint uVar7;
  uint uVar8;
  
  gp = 0x80b00;
  if ((param_1 & 0x7fffffff) < 0x7f800000) {
    if ((param_1 & 0x7fffffff) != 0) {
      if ((int)param_1 < 0) {
        uVar2 = FUN_ram_800244d6(param_1,param_1);
        param_1 = FUN_ram_80023f10(uVar2,uVar2);
      }
      else {
        iVar1 = (int)param_1 >> 0x17;
        if ((param_1 >> 0x17 & 0xff) == 0) {
          iVar4 = 0;
          uVar8 = param_1;
          do {
            iVar1 = iVar4;
            param_1 = uVar8 << 1;
            iVar6 = uVar8 << 9;
            iVar4 = iVar1 + 1;
            uVar8 = param_1;
          } while (-1 < iVar6);
          iVar1 = -iVar1;
        }
        uVar8 = param_1 & 0x7fffff | 0x800000;
        if ((iVar1 - 0x7fU & 1) != 0) {
          uVar8 = uVar8 << 1;
        }
        iVar4 = 0x19;
        uVar7 = 0;
        iVar6 = 0;
        uVar5 = 0x1000000;
        do {
          uVar8 = uVar8 * 2;
          iVar3 = iVar6 + uVar5;
          if (iVar3 <= (int)uVar8) {
            iVar6 = iVar3 + uVar5;
            uVar8 = uVar8 - iVar3;
            uVar7 = uVar7 + uVar5;
          }
          iVar4 = iVar4 + -1;
          uVar5 = uVar5 >> 1;
        } while (iVar4 != 0);
        if (uVar8 != 0) {
          uVar7 = uVar7 + 1 & 0xfffffffe;
        }
        param_1 = ((int)(iVar1 - 0x7fU) >> 1) * 0x800000 + ((int)uVar7 >> 1) + 0x3f000000;
      }
    }
  }
  else {
    uVar2 = FUN_ram_8002429c(param_1,param_1);
    param_1 = FUN_ram_80023bfa(param_1,uVar2);
  }
  return param_1;
}



/* ram:8003659a FUN_ram_8003659a */

undefined8 FUN_ram_8003659a(uint param_1,uint param_2)

{
  uint uVar1;
  int iVar2;
  undefined4 uVar3;
  uint uVar4;
  int iVar5;
  int iVar6;
  int iVar7;
  int iVar8;
  int iVar9;
  uint uVar10;
  int iVar11;
  undefined8 uVar12;
  
  gp = 0x80b00;
  if ((param_2 & 0x7ff00000) == 0x7ff00000) {
    uVar12 = FUN_ram_80022fca(param_1,param_2,param_1,param_2);
    uVar12 = FUN_ram_80022362(param_1,param_2,(int)uVar12,(int)((ulonglong)uVar12 >> 0x20));
    gp = 0x80b00;
    return uVar12;
  }
  if ((int)param_2 < 1) {
    if ((param_2 & 0x7fffffff) == 0 && param_1 == 0) {
      gp = 0x80b00;
      return CONCAT44(param_2,param_1);
    }
    iVar5 = 0;
    if (param_2 != 0) {
      uVar12 = FUN_ram_80023434(param_1,param_2,param_1,param_2);
      uVar3 = (undefined4)((ulonglong)uVar12 >> 0x20);
      uVar12 = FUN_ram_80022954((int)uVar12,uVar3,(int)uVar12,uVar3);
      gp = 0x80b00;
      return uVar12;
    }
    while (param_2 == 0) {
      iVar5 = iVar5 + -0x15;
      param_2 = param_1 >> 0xb;
      param_1 = param_1 << 0x15;
    }
  }
  else {
    iVar6 = (int)param_2 >> 0x14;
    iVar5 = 0;
    if (iVar6 != 0) goto LAB_ram_80036638;
  }
  uVar4 = 0;
  for (; -1 < (int)(param_2 << 0xb); param_2 = param_2 << 1) {
    uVar4 = uVar4 + 1;
  }
  iVar6 = iVar5 - (uVar4 - 1);
  param_2 = param_2 | param_1 >> (0x20 - uVar4 & 0x1f);
  param_1 = param_1 << (uVar4 & 0x1f);
LAB_ram_80036638:
  uVar4 = param_2 & 0xfffff | 0x100000;
  if ((iVar6 - 0x3ffU & 1) != 0) {
    uVar4 = uVar4 * 2 - ((int)param_1 >> 0x1f);
    param_1 = param_1 << 1;
  }
  iVar7 = uVar4 * 2 - ((int)param_1 >> 0x1f);
  param_1 = param_1 << 1;
  iVar8 = 0x16;
  iVar2 = 0;
  iVar5 = 0;
  uVar4 = 0x200000;
  do {
    iVar9 = iVar5 + uVar4;
    if (iVar9 <= iVar7) {
      iVar5 = iVar9 + uVar4;
      iVar7 = iVar7 - iVar9;
      iVar2 = iVar2 + uVar4;
    }
    iVar8 = iVar8 + -1;
    iVar7 = iVar7 * 2 - ((int)param_1 >> 0x1f);
    param_1 = param_1 << 1;
    uVar4 = uVar4 >> 1;
  } while (iVar8 != 0);
  uVar4 = 0;
  iVar9 = 0x20;
  uVar10 = 0x80000000;
  iVar8 = 0;
  do {
    uVar1 = uVar10 + iVar8;
    iVar11 = iVar5;
    if ((iVar5 < iVar7) || ((iVar7 == iVar5 && (uVar1 <= param_1)))) {
      iVar8 = uVar1 + uVar10;
      if (((int)uVar1 < 0) && (-1 < iVar8)) {
        iVar11 = iVar5 + 1;
      }
      iVar7 = iVar7 - iVar5;
      if (param_1 < uVar1) {
        iVar7 = iVar7 + -1;
      }
      param_1 = param_1 - uVar1;
      uVar4 = uVar4 + uVar10;
    }
    iVar9 = iVar9 + -1;
    iVar7 = iVar7 * 2 - ((int)param_1 >> 0x1f);
    param_1 = param_1 << 1;
    uVar10 = uVar10 >> 1;
    iVar5 = iVar11;
  } while (iVar9 != 0);
  if (iVar7 != 0 || param_1 != 0) {
    if (uVar4 == 0xffffffff) {
      iVar2 = iVar2 + 1;
      uVar4 = 0;
    }
    else {
      uVar4 = uVar4 + 1 & 0xfffffffe;
    }
  }
  return CONCAT44(((int)(iVar6 - 0x3ffU) >> 1) * 0x100000 + (iVar2 >> 1) + 0x3fe00000,
                  iVar2 << 0x1f | uVar4 >> 1);
}



/* ram:80036712 FUN_ram_80036712 */

undefined4 FUN_ram_80036712(uint param_1,undefined4 param_2)

{
  uint uVar1;
  int iVar2;
  undefined4 uVar3;
  undefined4 uVar4;
  undefined4 uVar5;
  
  gp = 0x80b00;
  uVar1 = param_1 & 0x7fffffff;
  if ((0x31ffffff < uVar1) || (iVar2 = FUN_ram_8002482c(), uVar3 = DAT_ram_8003c5f8, iVar2 != 0)) {
    uVar3 = FUN_ram_8002429c(param_1,param_1);
    uVar4 = FUN_ram_8002429c(uVar3,DAT_ram_8003c618);
    uVar5 = FUN_ram_8002429c(uVar3,DAT_ram_8003c750);
    uVar5 = FUN_ram_80023bfa(uVar5,DAT_ram_8003c754);
    uVar5 = FUN_ram_8002429c(uVar5,uVar3);
    uVar5 = FUN_ram_800244d6(uVar5,DAT_ram_8003c758);
    uVar5 = FUN_ram_8002429c(uVar5,uVar3);
    uVar5 = FUN_ram_80023bfa(uVar5,DAT_ram_8003c75c);
    uVar5 = FUN_ram_8002429c(uVar5,uVar3);
    uVar5 = FUN_ram_800244d6(uVar5,DAT_ram_8003c760);
    uVar5 = FUN_ram_8002429c(uVar5,uVar3);
    uVar5 = FUN_ram_80023bfa(uVar5,DAT_ram_8003c764);
    uVar5 = FUN_ram_8002429c(uVar5,uVar3);
    uVar3 = FUN_ram_8002429c(uVar5,uVar3);
    uVar5 = FUN_ram_8002429c(param_1,param_2);
    uVar3 = FUN_ram_800244d6(uVar3,uVar5);
    if (uVar1 < 0x3e99999a) {
      uVar3 = FUN_ram_800244d6(uVar4,uVar3);
      uVar5 = DAT_ram_8003c5f8;
    }
    else {
      iVar2 = DAT_ram_8003c74c;
      if (uVar1 < 0x3f480001) {
        iVar2 = uVar1 - 0x1000000;
      }
      uVar5 = FUN_ram_800244d6(DAT_ram_8003c5f8);
      uVar4 = FUN_ram_800244d6(uVar4,iVar2);
      uVar3 = FUN_ram_800244d6(uVar4,uVar3);
    }
    uVar3 = FUN_ram_800244d6(uVar5,uVar3);
  }
  return uVar3;
}



/* ram:8003684a FUN_ram_8003684a */

uint FUN_ram_8003684a(int param_1,uint *param_2,int param_3,int param_4,int param_5,int param_6)

{
  bool bVar1;
  undefined4 uVar2;
  undefined4 uVar3;
  undefined4 uVar4;
  undefined4 *puVar5;
  uint *puVar6;
  uint uVar7;
  undefined4 uVar8;
  undefined4 uVar9;
  uint uVar10;
  undefined4 uVar11;
  undefined4 uVar12;
  int iVar13;
  undefined1 *puVar14;
  int iVar15;
  uint uVar16;
  int iVar17;
  int iVar18;
  undefined4 uVar19;
  uint *puVar20;
  int iVar22;
  int iVar23;
  uint uVar24;
  int iVar25;
  int iVar26;
  undefined4 *puVar27;
  uint local_180 [20];
  undefined4 local_130 [20];
  uint auStack_e0 [20];
  undefined4 local_90 [20];
  undefined1 auStack_40 [12];
  uint *puVar21;
  
  gp = 0x80b00;
  iVar23 = *(int *)(&DAT_ram_8003c534 + param_5 * 4);
  iVar25 = param_4 + -1;
  iVar26 = 0;
  if (-5 < param_3) {
    iVar26 = (param_3 + -3) / 8;
  }
  iVar17 = param_3 + (iVar26 + 1) * -8;
  puVar5 = local_130;
  for (iVar22 = iVar26 - iVar25; iVar22 - (iVar26 - iVar25) <= iVar23 + iVar25; iVar22 = iVar22 + 1)
  {
    uVar4 = 0;
    if (-1 < iVar22) {
      uVar4 = FUN_ram_800248e2(*(undefined4 *)(iVar22 * 4 + param_6));
    }
    *puVar5 = uVar4;
    puVar5 = puVar5 + 1;
  }
  puVar5 = local_90;
  for (iVar22 = param_4; uVar3 = DAT_ram_8003c768, uVar2 = DAT_ram_8003c6c4,
      uVar12 = DAT_ram_8003c63c, uVar8 = DAT_ram_8003c618, uVar4 = DAT_ram_8003c5fc,
      iVar22 - param_4 <= iVar23; iVar22 = iVar22 + 1) {
    puVar27 = local_130 + iVar22;
    uVar4 = 0;
    for (iVar18 = 0; puVar27 = puVar27 + -1, iVar18 <= iVar25; iVar18 = iVar18 + 1) {
      uVar8 = FUN_ram_8002429c(*(undefined4 *)(iVar18 * 4 + param_1),*puVar27);
      uVar4 = FUN_ram_80023bfa(uVar4,uVar8);
    }
    *puVar5 = uVar4;
    puVar5 = puVar5 + 1;
  }
  iVar22 = iVar23;
  do {
    puVar20 = local_180;
    uVar19 = local_90[iVar22];
    puVar6 = puVar20;
    iVar18 = iVar22;
    while (0 < iVar18) {
      iVar18 = iVar18 + -1;
      FUN_ram_8002429c(uVar19,uVar4);
      FUN_ram_8002482c();
      uVar9 = FUN_ram_800248e2();
      uVar11 = FUN_ram_8002429c(uVar9,uVar12);
      FUN_ram_800244d6(uVar19,uVar11);
      uVar10 = FUN_ram_8002482c();
      *puVar6 = uVar10;
      puVar6 = puVar6 + 1;
      uVar19 = FUN_ram_80023bfa(uVar9,local_90[iVar18]);
    }
    uVar19 = FUN_ram_800370c8(uVar19,iVar17);
    FUN_ram_8002429c(uVar19,uVar2);
    uVar9 = FUN_ram_80037014();
    uVar9 = FUN_ram_8002429c(uVar9,uVar3);
    uVar19 = FUN_ram_800244d6(uVar19,uVar9);
    uVar10 = FUN_ram_8002482c();
    uVar9 = FUN_ram_800248e2();
    uVar19 = FUN_ram_800244d6(uVar19,uVar9);
    if (iVar17 < 1) {
      if (iVar17 == 0) {
        iVar18 = (int)local_180[iVar22 + -1] >> 7;
        goto LAB_ram_80036a08;
      }
      iVar18 = 0;
      iVar13 = FUN_ram_800241b0(uVar19,uVar8);
      if (-1 < iVar13) {
        iVar18 = 2;
        goto LAB_ram_80036a0c;
      }
    }
    else {
      iVar18 = (int)local_180[iVar22 + -1] >> (8U - iVar17 & 0x1f);
      uVar10 = uVar10 + iVar18;
      uVar7 = local_180[iVar22 + -1] - (iVar18 << (8U - iVar17 & 0x1f));
      local_180[iVar22 + -1] = uVar7;
      iVar18 = (int)uVar7 >> (7U - iVar17 & 0x1f);
LAB_ram_80036a08:
      if (0 < iVar18) {
LAB_ram_80036a0c:
        uVar10 = uVar10 + 1;
        bVar1 = false;
        for (iVar13 = 0; iVar13 < iVar22; iVar13 = iVar13 + 1) {
          uVar7 = *puVar20;
          if (bVar1) {
            uVar7 = 0xff - uVar7;
LAB_ram_80036b40:
            *puVar20 = uVar7;
            bVar1 = true;
          }
          else {
            bVar1 = false;
            if (uVar7 != 0) {
              uVar7 = 0x100 - uVar7;
              goto LAB_ram_80036b40;
            }
          }
          puVar20 = puVar20 + 1;
        }
        if (0 < iVar17) {
          if (iVar17 == 1) {
            puVar14 = auStack_40 + (iVar22 + -1) * 4;
            uVar7 = local_180[iVar22 + -1] & 0x7f;
          }
          else {
            if (iVar17 != 2) goto LAB_ram_80036a2e;
            puVar14 = auStack_40 + (iVar22 + -1) * 4;
            uVar7 = local_180[iVar22 + -1] & 0x3f;
          }
          *(uint *)(puVar14 + -0x140) = uVar7;
        }
LAB_ram_80036a2e:
        if ((iVar18 == 2) && (uVar19 = FUN_ram_800244d6(DAT_ram_8003c5f8,uVar19), bVar1)) {
          uVar9 = FUN_ram_800370c8(DAT_ram_8003c5f8,iVar17);
          uVar19 = FUN_ram_800244d6(uVar19,uVar9);
        }
      }
    }
    iVar13 = FUN_ram_8002415c(uVar19,0);
    if (iVar13 != 0) {
      uVar8 = FUN_ram_800370c8(uVar19,(iVar26 + 1) * 8 - param_3);
      uVar4 = DAT_ram_8003c63c;
      iVar25 = FUN_ram_800241b0(uVar8,DAT_ram_8003c63c);
      if (iVar25 < 0) {
        puVar14 = auStack_40 + iVar22 * 4;
        iVar13 = iVar22;
      }
      else {
        FUN_ram_8002429c(uVar8,DAT_ram_8003c5fc);
        FUN_ram_8002482c();
        uVar12 = FUN_ram_800248e2();
        uVar4 = FUN_ram_8002429c(uVar12,uVar4);
        FUN_ram_800244d6(uVar8,uVar4);
        uVar7 = FUN_ram_8002482c();
        local_180[iVar22] = uVar7;
        iVar17 = iVar17 + 8;
        puVar14 = auStack_40 + (iVar22 + 1) * 4;
        iVar13 = iVar22 + 1;
        uVar8 = uVar12;
      }
      uVar4 = FUN_ram_8002482c(uVar8);
      *(undefined4 *)(puVar14 + -0x140) = uVar4;
      goto LAB_ram_80036a8e;
    }
    uVar7 = 0;
    iVar13 = iVar22 + -1;
    for (iVar15 = iVar13; iVar23 <= iVar15; iVar15 = iVar15 + -1) {
      uVar7 = uVar7 | local_180[iVar15];
    }
    if (uVar7 != 0) {
      for (; iVar17 = iVar17 + -8, local_180[iVar13] == 0; iVar13 = iVar13 + -1) {
      }
LAB_ram_80036a8e:
      uVar8 = FUN_ram_800370c8(DAT_ram_8003c5f8,iVar17);
      uVar4 = DAT_ram_8003c5fc;
      for (iVar25 = iVar13; iVar26 = iVar13, -1 < iVar25; iVar25 = iVar25 + -1) {
        uVar12 = FUN_ram_800248e2(local_180[iVar25]);
        uVar12 = FUN_ram_8002429c(uVar12,uVar8);
        local_90[iVar25] = uVar12;
        uVar8 = FUN_ram_8002429c(uVar8,uVar4);
      }
      for (; -1 < iVar26; iVar26 = iVar26 + -1) {
        puVar27 = &DAT_ram_8003c508;
        puVar5 = local_90 + iVar26;
        uVar7 = 0;
        for (iVar25 = 0; (iVar25 <= iVar23 && (iVar25 <= iVar13 - iVar26)); iVar25 = iVar25 + 1) {
          uVar4 = *puVar27;
          puVar27 = puVar27 + 1;
          uVar4 = FUN_ram_8002429c(uVar4,*puVar5);
          uVar7 = FUN_ram_80023bfa(uVar7,uVar4);
          puVar5 = puVar5 + 1;
        }
        auStack_e0[iVar13 - iVar26] = uVar7;
      }
      if (param_5 < 3) {
        if (param_5 < 1) {
          uVar7 = 0;
          if (param_5 == 0) {
            for (; -1 < iVar13; iVar13 = iVar13 + -1) {
              uVar7 = FUN_ram_80023bfa(uVar7,auStack_e0[iVar13]);
            }
            if (iVar18 != 0) {
              uVar7 = uVar7 ^ 0x80000000;
            }
            *param_2 = uVar7;
          }
        }
        else {
          uVar7 = 0;
          for (iVar23 = iVar13; -1 < iVar23; iVar23 = iVar23 + -1) {
            uVar7 = FUN_ram_80023bfa(uVar7,auStack_e0[iVar23]);
          }
          uVar16 = uVar7;
          if (iVar18 != 0) {
            uVar16 = uVar7 ^ 0x80000000;
          }
          *param_2 = uVar16;
          puVar6 = auStack_e0;
          uVar7 = FUN_ram_800244d6(auStack_e0[0],uVar7);
          for (iVar23 = 1; puVar6 = puVar6 + 1, iVar23 <= iVar13; iVar23 = iVar23 + 1) {
            uVar7 = FUN_ram_80023bfa(uVar7,*puVar6);
          }
          if (iVar18 != 0) {
            uVar7 = uVar7 ^ 0x80000000;
          }
          param_2[1] = uVar7;
        }
      }
      else if (param_5 == 3) {
        puVar6 = auStack_e0 + iVar13;
        puVar20 = puVar6;
        for (iVar23 = iVar13; puVar21 = puVar20 + -1, iVar25 = iVar13, 0 < iVar23;
            iVar23 = iVar23 + -1) {
          uVar24 = *puVar21;
          uVar16 = *puVar20;
          uVar7 = FUN_ram_80023bfa(uVar24,uVar16);
          uVar4 = FUN_ram_800244d6(uVar24,uVar7);
          uVar16 = FUN_ram_80023bfa(uVar4,uVar16);
          *puVar20 = uVar16;
          *puVar21 = uVar7;
          puVar20 = puVar21;
        }
        for (; puVar20 = puVar6 + -1, 1 < iVar25; iVar25 = iVar25 + -1) {
          uVar24 = *puVar20;
          uVar16 = *puVar6;
          uVar7 = FUN_ram_80023bfa(uVar24,uVar16);
          uVar4 = FUN_ram_800244d6(uVar24,uVar7);
          uVar16 = FUN_ram_80023bfa(uVar4,uVar16);
          *puVar6 = uVar16;
          *puVar20 = uVar7;
          puVar6 = puVar20;
        }
        uVar7 = 0;
        for (; 1 < iVar13; iVar13 = iVar13 + -1) {
          uVar7 = FUN_ram_80023bfa(uVar7,auStack_e0[iVar13]);
        }
        if (iVar18 == 0) {
          *param_2 = auStack_e0[0];
          param_2[1] = auStack_e0[1];
          param_2[2] = uVar7;
        }
        else {
          *param_2 = auStack_e0[0] ^ 0x80000000;
          param_2[1] = auStack_e0[1] ^ 0x80000000;
          param_2[2] = uVar7 ^ 0x80000000;
        }
      }
      return uVar10 & 7;
    }
    iVar18 = 1;
    puVar6 = local_180 + iVar23;
    while (puVar6 = puVar6 + -1, *puVar6 == 0) {
      iVar18 = iVar18 + 1;
    }
    puVar5 = local_130 + iVar22 + param_4;
    iVar18 = iVar22 + iVar18;
    iVar13 = iVar22;
    while (iVar13 = iVar13 + 1, iVar22 = iVar18, iVar13 <= iVar18) {
      uVar19 = FUN_ram_800248e2(*(undefined4 *)(iVar26 * 4 + iVar13 * 4 + param_6));
      *puVar5 = uVar19;
      uVar19 = 0;
      puVar27 = puVar5;
      for (iVar22 = 0; iVar22 <= iVar25; iVar22 = iVar22 + 1) {
        uVar9 = FUN_ram_8002429c(*(undefined4 *)(iVar22 * 4 + param_1),*puVar27);
        uVar19 = FUN_ram_80023bfa(uVar19,uVar9);
        puVar27 = puVar27 + -1;
      }
      local_90[iVar13] = uVar19;
      puVar5 = puVar5 + 1;
    }
  } while( true );
}



/* ram:80036e92 FUN_ram_80036e92 */

uint FUN_ram_80036e92(uint param_1,undefined4 param_2,int param_3)

{
  int iVar1;
  undefined4 uVar2;
  undefined4 uVar3;
  undefined4 uVar4;
  undefined4 uVar5;
  
  gp = 0x80b00;
  if ((0x31ffffff < (param_1 & 0x7fffffff)) || (iVar1 = FUN_ram_8002482c(), iVar1 != 0)) {
    uVar2 = FUN_ram_8002429c(param_1,param_1);
    uVar3 = FUN_ram_8002429c(param_1,uVar2);
    uVar4 = FUN_ram_8002429c(uVar2,DAT_ram_8003c76c);
    uVar4 = FUN_ram_800244d6(uVar4,DAT_ram_8003c770);
    uVar4 = FUN_ram_8002429c(uVar4,uVar2);
    uVar4 = FUN_ram_80023bfa(uVar4,DAT_ram_8003c774);
    uVar4 = FUN_ram_8002429c(uVar4,uVar2);
    uVar4 = FUN_ram_800244d6(uVar4,DAT_ram_8003c778);
    uVar4 = FUN_ram_8002429c(uVar4,uVar2);
    uVar4 = FUN_ram_80023bfa(uVar4,DAT_ram_8003c77c);
    if (param_3 == 0) {
      uVar2 = FUN_ram_8002429c(uVar2,uVar4);
      uVar2 = FUN_ram_800244d6(uVar2,DAT_ram_8003c728);
      uVar2 = FUN_ram_8002429c(uVar2,uVar3);
      param_1 = FUN_ram_80023bfa(param_1,uVar2);
    }
    else {
      uVar5 = FUN_ram_8002429c(param_2,DAT_ram_8003c618);
      uVar4 = FUN_ram_8002429c(uVar3,uVar4);
      uVar4 = FUN_ram_800244d6(uVar5,uVar4);
      uVar2 = FUN_ram_8002429c(uVar4,uVar2);
      uVar2 = FUN_ram_800244d6(uVar2,param_2);
      uVar3 = FUN_ram_8002429c(uVar3,DAT_ram_8003c728);
      uVar2 = FUN_ram_80023bfa(uVar2,uVar3);
      param_1 = FUN_ram_800244d6(param_1,uVar2);
    }
  }
  return param_1;
}



/* ram:80036fc8 FUN_ram_80036fc8 */

undefined4 FUN_ram_80036fc8(int param_1,uint param_2)

{
  undefined4 *puVar1;
  undefined4 uVar2;
  
  gp = 0x80b00;
  if (param_1 != 0) {
    param_2 = param_2 ^ 0x80000000;
  }
  uVar2 = FUN_ram_8002429c(param_2);
  puVar1 = (undefined4 *)FUN_ram_800371e4();
  *puVar1 = 0x22;
  return uVar2;
}



/* ram:80036fe8 FUN_ram_80036fe8 */

void FUN_ram_80036fe8(undefined4 param_1)

{
  gp = 0x80b00;
  FUN_ram_80036fc8(param_1,DAT_ram_8003c780);
  return;
}



/* ram:80036ff4 FUN_ram_80036ff4 */

void FUN_ram_80036ff4(undefined4 param_1)

{
  gp = 0x80b00;
  FUN_ram_80036fc8(param_1,DAT_ram_8003c784);
  return;
}



/* ram:80037000 FUN_ram_80037000 */

uint FUN_ram_80037000(uint param_1)

{
  gp = 0x80b00;
  return param_1 & 0x7fffffff;
}



/* ram:80037006 FUN_ram_80037006 */

bool FUN_ram_80037006(uint param_1)

{
  gp = 0x80b00;
  return (param_1 & 0x7fffffff) < 0x7f800000;
}



/* ram:80037014 FUN_ram_80037014 */

uint FUN_ram_80037014(uint param_1)

{
  uint uVar1;
  undefined4 uVar2;
  int iVar3;
  uint uVar4;
  
  gp = 0x80b00;
  uVar4 = param_1 & 0x7fffffff;
  uVar1 = ((param_1 << 1) >> 0x18) - 0x7f;
  if ((int)uVar1 < 0x17) {
    if ((int)uVar1 < 0) {
      uVar2 = FUN_ram_80023bfa(param_1,DAT_ram_8003c788);
      iVar3 = FUN_ram_800241b0(uVar2,0);
      if (0 < iVar3) {
        if ((int)param_1 < 0) {
          param_1 = 0xbf800000;
          if (uVar4 == 0) {
            param_1 = 0x80000000;
          }
        }
        else {
          param_1 = 0;
        }
      }
    }
    else {
      uVar4 = 0x7fffff >> (uVar1 & 0x1f);
      if ((uVar4 & param_1) != 0) {
        uVar2 = FUN_ram_80023bfa(param_1,DAT_ram_8003c788);
        iVar3 = FUN_ram_800241b0(uVar2,0);
        if (0 < iVar3) {
          if ((int)param_1 < 0) {
            param_1 = param_1 + (0x800000 >> (uVar1 & 0x1f));
          }
          param_1 = param_1 & ~uVar4;
        }
      }
    }
  }
  else if (0x7f7fffff < uVar4) {
    param_1 = FUN_ram_80023bfa();
  }
  return param_1;
}



/* ram:800370c8 FUN_ram_800370c8 */

uint FUN_ram_800370c8(uint param_1,int param_2)

{
  uint uVar1;
  uint uVar2;
  
  gp = 0x80b00;
  if ((param_1 & 0x7fffffff) == 0) {
    return param_1;
  }
  if (0x7f7fffff < (param_1 & 0x7fffffff)) {
    uVar1 = FUN_ram_80023bfa(param_1,param_1);
    gp = 0x80b00;
    return uVar1;
  }
  if ((param_1 >> 0x17 & 0xff) == 0) {
    param_1 = FUN_ram_8002429c(param_1,DAT_ram_8003c78c);
    uVar1 = param_1;
    uVar2 = DAT_ram_8003c790;
    if (param_2 < -50000) goto LAB_ram_80037148;
    uVar1 = ((int)param_1 >> 0x17 & 0xffU) - 0x19;
  }
  else {
    uVar1 = (param_1 & 0x7fffffff) >> 0x17;
  }
  param_2 = uVar1 + param_2;
  if (param_2 < 0xff) {
    if (0 < param_2) {
      gp = 0x80b00;
      return param_1 & 0x807fffff | param_2 * 0x800000;
    }
    if (param_2 < -0x16) {
      uVar1 = DAT_ram_8003c790;
      uVar2 = DAT_ram_8003c790;
      if ((int)param_1 < 0) {
        uVar1 = DAT_ram_8003c798;
      }
    }
    else {
      uVar1 = param_1 & 0x807fffff | (param_2 + 0x19) * 0x800000;
      uVar2 = DAT_ram_8003c79c;
    }
  }
  else {
    uVar1 = DAT_ram_8003c788;
    uVar2 = DAT_ram_8003c788;
    if ((int)param_1 < 0) {
      uVar1 = DAT_ram_8003c794;
    }
  }
LAB_ram_80037148:
  uVar1 = FUN_ram_8002429c(uVar1,uVar2);
  return uVar1;
}



/* ram:800371aa FUN_ram_800371aa */

void FUN_ram_800371aa(void)

{
  undefined4 uVar1;
  
  uVar1 = *(undefined4 *)(DAT_ram_0008058c + 0xc);
  do {
    FUN_ram_800371ea(uVar1,"assertion \"%s\" failed: file \"%s\", line %d%s%s\n");
    uVar1 = FUN_ram_800378d8();
  } while( true );
}



/* ram:800371e4 FUN_ram_800371e4 */

undefined4 FUN_ram_800371e4(void)

{
  gp = 0x80b00;
  return DAT_ram_0008058c;
}



/* ram:800371ea FUN_ram_800371ea */

void FUN_ram_800371ea(undefined4 param_1,undefined4 param_2)

{
  gp = 0x80b00;
  FUN_ram_800372a0(DAT_ram_0008058c,param_1,param_2);
  return;
}



/* ram:8003720e FUN_ram_8003720e */

int FUN_ram_8003720e(int param_1,int param_2,int param_3)

{
  uint uVar1;
  int iVar2;
  byte *pbVar3;
  
  gp = 0x80b00;
  iVar2 = 0;
  do {
    if (param_3 == iVar2) {
      return 0;
    }
    pbVar3 = (byte *)(param_1 + iVar2);
    iVar2 = iVar2 + 1;
    uVar1 = (uint)*(byte *)(param_2 + iVar2 + -1);
  } while (*pbVar3 == uVar1);
  return *pbVar3 - uVar1;
}



/* ram:80037234 FUN_ram_80037234 */

int FUN_ram_80037234(undefined4 param_1,int param_2,undefined4 *param_3)

{
  int iVar1;
  undefined1 *puVar2;
  
  gp = 0x80b00;
  iVar1 = param_3[2] + -1;
  param_3[2] = iVar1;
  if ((iVar1 < 0) && ((iVar1 < (int)param_3[6] || (param_2 == 10)))) {
    iVar1 = FUN_ram_8003771e();
    return iVar1;
  }
  puVar2 = (undefined1 *)*param_3;
  *param_3 = puVar2 + 1;
  *puVar2 = (char)param_2;
  return param_2;
}



/* ram:8003725c FUN_ram_8003725c */

undefined4 FUN_ram_8003725c(undefined4 param_1,undefined4 param_2,undefined1 *param_3,int param_4)

{
  undefined1 *puVar1;
  int iVar2;
  
  gp = 0x80b00;
  puVar1 = param_3 + param_4;
  do {
    if (param_3 == puVar1) {
      gp = 0x80b00;
      return 0;
    }
    iVar2 = FUN_ram_80037234(param_1,*param_3,param_2);
    param_3 = param_3 + 1;
  } while (iVar2 != -1);
  return 0xffffffff;
}



/* ram:800372a0 FUN_ram_800372a0 */

/* WARNING: Removing unreachable block (ram,0x80037508) */

int FUN_ram_800372a0(int param_1,undefined *param_2,byte *param_3,int *param_4)

{
  int iVar1;
  bool bVar2;
  int *piVar3;
  byte *pbVar4;
  int unaff_s4;
  int *piStack_a4;
  uint uStack_a0;
  int iStack_9c;
  undefined4 uStack_98;
  int iStack_94;
  int iStack_8c;
  byte bStack_88;
  undefined1 uStack_87;
  undefined1 uStack_86;
  undefined1 uStack_5d;
  undefined4 uStack_48;
  
  gp = 0x80b00;
  if ((param_1 != 0) && (*(int *)(param_1 + 0x18) == 0)) {
    FUN_ram_80037b42();
  }
  if (param_2 == &DAT_ram_8003c580) {
    param_2 = *(undefined **)(param_1 + 4);
  }
  else if (param_2 == &DAT_ram_8003c560) {
    param_2 = *(undefined **)(param_1 + 8);
  }
  else if (param_2 == &DAT_ram_8003c540) {
    param_2 = *(undefined **)(param_1 + 0xc);
  }
  if ((((*(ushort *)(param_2 + 0xc) & 8) == 0) || (*(int *)(param_2 + 0x10) == 0)) &&
     (iVar1 = FUN_ram_800377de(param_1,param_2), iVar1 != 0)) {
    return -1;
  }
  uStack_87 = 0x20;
  iStack_8c = 0;
  uStack_86 = 0x30;
  piStack_a4 = param_4;
  pbVar4 = param_3;
  do {
    for (; (*param_3 != 0 && (*param_3 != 0x25)); param_3 = param_3 + 1) {
    }
    if (param_3 != pbVar4) {
      iVar1 = FUN_ram_8003725c(param_1,param_2,pbVar4,(int)param_3 - (int)pbVar4);
      if (iVar1 == -1) {
LAB_ram_80037524:
        if ((*(ushort *)(param_2 + 0xc) & 0x40) != 0) {
          gp = 0x80b00;
          return -1;
        }
        gp = 0x80b00;
        return iStack_8c;
      }
      iStack_8c = iStack_8c + ((int)param_3 - (int)pbVar4);
    }
    if (*param_3 == 0) goto LAB_ram_80037524;
    uStack_a0 = 0;
    iStack_94 = 0;
    iStack_9c = -1;
    uStack_98 = 0;
    uStack_5d = 0;
    uStack_48 = 0;
    pbVar4 = param_3 + 1;
    while( true ) {
      iVar1 = FUN_ram_80037dc6("#-0+ ",*pbVar4,5);
      param_3 = pbVar4 + 1;
      if (iVar1 == 0) break;
      uStack_a0 = uStack_a0 | 1 << (iVar1 + 0x7ffc667cU & 0x1f);
      pbVar4 = param_3;
    }
    if ((uStack_a0 & 0x10) != 0) {
      uStack_5d = 0x20;
    }
    if ((uStack_a0 & 8) != 0) {
      uStack_5d = 0x2b;
    }
    if (*pbVar4 == 0x2a) {
      piVar3 = piStack_a4 + 1;
      iStack_94 = *piStack_a4;
      piStack_a4 = piVar3;
      if (iStack_94 < 0) {
        iStack_94 = -iStack_94;
        uStack_a0 = uStack_a0 | 2;
      }
    }
    else {
      bVar2 = false;
      param_3 = pbVar4;
      iVar1 = iStack_94;
      while( true ) {
        if (9 < *param_3 - 0x30) break;
        bVar2 = true;
        iVar1 = iVar1 * 10 + (*param_3 - 0x30);
        param_3 = param_3 + 1;
      }
      if (bVar2) {
        iStack_94 = iVar1;
      }
    }
    if (*param_3 == 0x2e) {
      if (param_3[1] == 0x2a) {
        param_3 = param_3 + 2;
        piVar3 = piStack_a4 + 1;
        iVar1 = *piStack_a4;
        piStack_a4 = piVar3;
        if (iVar1 < 0) {
          iVar1 = -1;
        }
      }
      else {
        iStack_9c = 0;
        bVar2 = false;
        iVar1 = 0;
        while( true ) {
          param_3 = param_3 + 1;
          if (9 < *param_3 - 0x30) break;
          bVar2 = true;
          iVar1 = iVar1 * 10 + (*param_3 - 0x30);
        }
        if (!bVar2) goto LAB_ram_8003749c;
      }
      iStack_9c = iVar1;
    }
LAB_ram_8003749c:
    iVar1 = FUN_ram_80037dc6(&DAT_ram_8003998c,*param_3,3);
    if (iVar1 != 0) {
      uStack_a0 = uStack_a0 | 0x40 << (iVar1 + 0x7ffc6674U & 0x1f);
      param_3 = param_3 + 1;
    }
    bStack_88 = *param_3;
    param_3 = param_3 + 1;
    iVar1 = FUN_ram_80037dc6("efgEFG",bStack_88,6);
    if (iVar1 == 0) {
      unaff_s4 = FUN_ram_8003806a(param_1,&uStack_a0,param_2,FUN_ram_8003725c,&piStack_a4);
      if (unaff_s4 == -1) goto LAB_ram_80037524;
    }
    else if ((uStack_a0 & 0x100) == 0) {
      piStack_a4 = (int *)(((int)piStack_a4 + 7U & 0xfffffff8) + 8);
    }
    else {
      piStack_a4 = piStack_a4 + 1;
    }
    iStack_8c = iStack_8c + unaff_s4;
    pbVar4 = param_3;
  } while( true );
}



/* ram:80037546 FUN_ram_80037546 */

void FUN_ram_80037546(undefined4 param_1)

{
  int iVar1;
  
  iVar1 = DAT_ram_0008058c;
  gp = 0x80b00;
  if ((DAT_ram_0008058c != 0) && (*(int *)(DAT_ram_0008058c + 0x18) == 0)) {
    FUN_ram_80037b42();
  }
  FUN_ram_800372a0(iVar1,*(undefined4 *)(iVar1 + 8),param_1);
  return;
}



/* ram:80037580 FUN_ram_80037580 */

undefined4 FUN_ram_80037580(int param_1,char *param_2)

{
  char cVar1;
  undefined4 *unaff_s0;
  int iVar2;
  char *pcVar3;
  undefined1 *puVar4;
  char *unaff_s2;
  
  gp = 0x80b00;
  if (param_1 == 0) {
    ebreak();
  }
  else {
    if (*(int *)(param_1 + 0x18) == 0) {
      FUN_ram_80037b42();
      unaff_s0 = *(undefined4 **)(param_1 + 8);
      if (*(int *)(param_1 + 0x18) == 0) {
        FUN_ram_80037b42(param_1);
      }
    }
    else {
      unaff_s0 = *(undefined4 **)(param_1 + 8);
    }
    unaff_s2 = param_2;
    if (unaff_s0 == (undefined4 *)&DAT_ram_8003c580) {
      unaff_s0 = *(undefined4 **)(param_1 + 4);
      goto LAB_ram_800375a8;
    }
  }
  if (unaff_s0 == (undefined4 *)&DAT_ram_8003c560) {
    unaff_s0 = *(undefined4 **)(param_1 + 8);
  }
  else if (unaff_s0 == (undefined4 *)&DAT_ram_8003c540) {
    unaff_s0 = *(undefined4 **)(param_1 + 0xc);
  }
LAB_ram_800375a8:
  if ((((*(ushort *)(unaff_s0 + 3) & 8) != 0) && (unaff_s0[4] != 0)) ||
     (iVar2 = FUN_ram_800377de(param_1,unaff_s0), iVar2 == 0)) {
    do {
      while( true ) {
        cVar1 = *unaff_s2;
        iVar2 = unaff_s0[2] + -1;
        if (cVar1 == '\0') {
          unaff_s0[2] = iVar2;
          if (iVar2 < 0) {
            iVar2 = FUN_ram_8003771e(param_1,10,unaff_s0);
            if (iVar2 == -1) {
              gp = 0x80b00;
              return 0xffffffff;
            }
          }
          else {
            puVar4 = (undefined1 *)*unaff_s0;
            *unaff_s0 = puVar4 + 1;
            *puVar4 = 10;
          }
          gp = 0x80b00;
          return 10;
        }
        unaff_s0[2] = iVar2;
        unaff_s2 = unaff_s2 + 1;
        if ((iVar2 < 0) && ((iVar2 < (int)unaff_s0[6] || (cVar1 == '\n')))) break;
        pcVar3 = (char *)*unaff_s0;
        *unaff_s0 = pcVar3 + 1;
        *pcVar3 = cVar1;
      }
      iVar2 = FUN_ram_8003771e(param_1,cVar1,unaff_s0);
    } while (iVar2 != -1);
  }
  return 0xffffffff;
}



/* ram:80037662 FUN_ram_80037662 */

void FUN_ram_80037662(undefined4 param_1)

{
  gp = 0x80b00;
  FUN_ram_80037580(DAT_ram_0008058c,param_1);
  return;
}



/* ram:8003766c FUN_ram_8003766c */

uint FUN_ram_8003766c(void)

{
  undefined4 *puVar1;
  int iVar2;
  uint uVar3;
  uint uVar4;
  
  iVar2 = DAT_ram_0008058c;
  gp = 0x80b00;
  if (*(int *)(DAT_ram_0008058c + 0x38) == 0) {
    puVar1 = (undefined4 *)FUN_ram_80037dbe(0x18);
    *(undefined4 **)(iVar2 + 0x38) = puVar1;
    if (puVar1 == (undefined4 *)0x0) {
      puVar1 = (undefined4 *)
               FUN_ram_800371aa("/home/builder/repos/riscv-gnu-toolchain/newlib/newlib/libc/stdlib/rand.c"
                                ,0x4e,0,"REENT malloc succeeded");
    }
    *puVar1 = 0xabcd330e;
    puVar1[1] = 0xe66d1234;
    puVar1[2] = 0x5deec;
    *(undefined2 *)(puVar1 + 3) = 0xb;
    puVar1[4] = 1;
    puVar1[5] = 0;
  }
  iVar2 = *(int *)(iVar2 + 0x38);
  uVar3 = *(uint *)(iVar2 + 0x10);
  uVar4 = uVar3 * 0x4c957f2d + 1;
  uVar3 = (uint)(uVar4 < uVar3 * 0x4c957f2d) +
          *(int *)(iVar2 + 0x14) * 0x4c957f2d + uVar3 * 0x5851f42d +
          (int)((ulonglong)uVar3 * 0x4c957f2d >> 0x20);
  *(uint *)(iVar2 + 0x14) = uVar3;
  *(uint *)(iVar2 + 0x10) = uVar4;
  return uVar3 & 0x7fffffff;
}



/* ram:8003770c FUN_ram_8003770c */

char * FUN_ram_8003770c(char *param_1)

{
  char cVar1;
  char *pcVar2;
  
  gp = 0x80b00;
  pcVar2 = param_1;
  do {
    cVar1 = *pcVar2;
    pcVar2 = pcVar2 + 1;
  } while (cVar1 != '\0');
  return pcVar2 + (-1 - (int)param_1);
}



/* ram:8003771e FUN_ram_8003771e */

uint FUN_ram_8003771e(int param_1,byte param_2,int *param_3)

{
  int iVar1;
  int iVar2;
  byte *pbVar3;
  uint uVar4;
  
  gp = 0x80b00;
  if ((param_1 != 0) && (*(int *)(param_1 + 0x18) == 0)) {
    FUN_ram_80037b42();
  }
  if (param_3 == (int *)&DAT_ram_8003c580) {
    param_3 = *(int **)(param_1 + 4);
  }
  else if (param_3 == (int *)&DAT_ram_8003c560) {
    param_3 = *(int **)(param_1 + 8);
  }
  else if (param_3 == (int *)&DAT_ram_8003c540) {
    param_3 = *(int **)(param_1 + 0xc);
  }
  param_3[2] = param_3[6];
  if ((((*(ushort *)(param_3 + 3) & 8) != 0) && (param_3[4] != 0)) ||
     (iVar1 = FUN_ram_800377de(param_1,param_3), iVar1 == 0)) {
    uVar4 = (uint)param_2;
    iVar1 = *param_3 - param_3[4];
    if (param_3[5] <= iVar1) {
      iVar2 = FUN_ram_80037a22(param_1,param_3);
      iVar1 = 0;
      if (iVar2 != 0) {
        gp = 0x80b00;
        return 0xffffffff;
      }
    }
    param_3[2] = param_3[2] + -1;
    pbVar3 = (byte *)*param_3;
    *param_3 = (int)(pbVar3 + 1);
    *pbVar3 = param_2;
    if (param_3[5] != iVar1 + 1) {
      if ((*(ushort *)(param_3 + 3) & 1) == 0) {
        gp = 0x80b00;
        return uVar4;
      }
      if (uVar4 != 10) {
        gp = 0x80b00;
        return uVar4;
      }
    }
    iVar1 = FUN_ram_80037a22(param_1,param_3);
    if (iVar1 == 0) {
      gp = 0x80b00;
      return uVar4;
    }
  }
  return 0xffffffff;
}



/* ram:800377de FUN_ram_800377de */

undefined4 FUN_ram_800377de(undefined4 *param_1,undefined4 *param_2)

{
  int iVar1;
  undefined4 uVar2;
  ushort uVar3;
  
  iVar1 = DAT_ram_0008058c;
  gp = 0x80b00;
  if ((DAT_ram_0008058c != 0) && (*(int *)(DAT_ram_0008058c + 0x18) == 0)) {
    FUN_ram_80037b42(DAT_ram_0008058c);
  }
  if (param_2 == (undefined4 *)&DAT_ram_8003c580) {
    param_2 = *(undefined4 **)(iVar1 + 4);
  }
  else if (param_2 == (undefined4 *)&DAT_ram_8003c560) {
    param_2 = *(undefined4 **)(iVar1 + 8);
  }
  else if (param_2 == (undefined4 *)&DAT_ram_8003c540) {
    param_2 = *(undefined4 **)(iVar1 + 0xc);
  }
  uVar3 = *(ushort *)(param_2 + 3);
  if ((uVar3 & 8) == 0) {
    if ((uVar3 & 0x10) == 0) {
      *param_1 = 9;
      goto LAB_ram_8003781e;
    }
    if ((uVar3 & 4) != 0) {
      if ((undefined4 *)param_2[0xd] != (undefined4 *)0x0) {
        if ((undefined4 *)param_2[0xd] != param_2 + 0x11) {
          FUN_ram_80037de0(param_1);
        }
        param_2[0xd] = 0;
      }
      param_2[1] = 0;
      *(ushort *)(param_2 + 3) = *(ushort *)(param_2 + 3) & 0xffdb;
      *param_2 = param_2[4];
    }
    *(ushort *)(param_2 + 3) = *(ushort *)(param_2 + 3) | 8;
  }
  if ((param_2[4] == 0) && ((*(ushort *)(param_2 + 3) & 0x280) != 0x200)) {
    FUN_ram_80037d1a(param_1,param_2);
  }
  uVar3 = *(ushort *)(param_2 + 3);
  if ((uVar3 & 1) == 0) {
    uVar2 = 0;
    if ((uVar3 & 2) == 0) {
      uVar2 = param_2[5];
    }
    param_2[2] = uVar2;
  }
  else {
    param_2[2] = 0;
    param_2[6] = -param_2[5];
  }
  if (param_2[4] != 0) {
    gp = 0x80b00;
    return 0;
  }
  if ((uVar3 & 0x80) == 0) {
    gp = 0x80b00;
    return 0;
  }
LAB_ram_8003781e:
  *(ushort *)(param_2 + 3) = uVar3 | 0x40;
  return 0xffffffff;
}



/* ram:800378d8 FUN_ram_800378d8 */

undefined4 FUN_ram_800378d8(void)

{
  ushort uVar1;
  uint *puVar2;
  int *piVar3;
  int *piVar4;
  int iVar5;
  code *pcVar6;
  int iVar7;
  uint uVar8;
  uint uVar9;
  int iVar10;
  undefined8 uVar11;
  
  gp = 0x80b00;
  FUN_ram_80038356(6);
  uVar11 = FUN_ram_800385a8(1);
  piVar3 = (int *)((ulonglong)uVar11 >> 0x20);
  puVar2 = (uint *)uVar11;
  uVar8 = (uint)(short)piVar3[3];
  if ((uVar8 & 8) == 0) {
    if ((piVar3[1] < 1) && (piVar3[0x10] < 1)) {
      gp = 0x80b00;
      return 0;
    }
    pcVar6 = (code *)piVar3[0xb];
    if (pcVar6 == (code *)0x0) {
      gp = 0x80b00;
      return 0;
    }
    uVar9 = *puVar2;
    *puVar2 = 0;
    if ((int)(uVar8 << 0x13) < 0) {
      iVar5 = piVar3[0x15];
    }
    else {
      iVar5 = (*pcVar6)(puVar2,piVar3[8],0,1);
      if ((iVar5 == -1) && (uVar8 = *puVar2, uVar8 != 0)) {
        if ((uVar8 == 0x1d) || (uVar8 == 0x16)) {
          *puVar2 = uVar9;
          gp = 0x80b00;
          return 0;
        }
LAB_ram_800379fe:
        uVar1 = *(ushort *)(piVar3 + 3);
        goto LAB_ram_80037a06;
      }
    }
    if (((*(ushort *)(piVar3 + 3) & 4) != 0) && (iVar5 = iVar5 - piVar3[1], piVar3[0xd] != 0)) {
      iVar5 = iVar5 - piVar3[0x10];
    }
    iVar5 = (*(code *)piVar3[0xb])(puVar2,piVar3[8],iVar5,0);
    uVar1 = *(ushort *)(piVar3 + 3);
    if ((iVar5 == -1) && ((0x1d < *puVar2 || ((0x20400001U >> (*puVar2 & 0x1f) & 1) == 0)))) {
LAB_ram_80037a06:
      *(ushort *)(piVar3 + 3) = uVar1 | 0x40;
      gp = 0x80b00;
      return 0xffffffff;
    }
    piVar3[1] = 0;
    *piVar3 = piVar3[4];
    if (((int)((uint)uVar1 << 0x13) < 0) && ((iVar5 != -1 || (*puVar2 == 0)))) {
      piVar3[0x15] = iVar5;
    }
    piVar4 = (int *)piVar3[0xd];
    *puVar2 = uVar9;
    if (piVar4 != (int *)0x0) {
      if (piVar4 != piVar3 + 0x11) {
        FUN_ram_80037de0(puVar2);
      }
      piVar3[0xd] = 0;
    }
  }
  else {
    iVar5 = piVar3[4];
    if (iVar5 != 0) {
      iVar10 = *piVar3;
      *piVar3 = iVar5;
      iVar10 = iVar10 - iVar5;
      iVar7 = 0;
      if ((uVar8 & 3) == 0) {
        iVar7 = piVar3[5];
      }
      piVar3[2] = iVar7;
      for (; 0 < iVar10; iVar10 = iVar10 - iVar7) {
        iVar7 = (*(code *)piVar3[10])(puVar2,piVar3[8],iVar5,iVar10);
        if (iVar7 < 1) goto LAB_ram_800379fe;
        iVar5 = iVar5 + iVar7;
      }
    }
  }
  return 0;
}



/* ram:800378e8 FUN_ram_800378e8 */

undefined4 FUN_ram_800378e8(uint *param_1,int *param_2)

{
  ushort uVar1;
  int *piVar2;
  int iVar3;
  code *pcVar4;
  int iVar5;
  uint uVar6;
  uint uVar7;
  int iVar8;
  
  gp = 0x80b00;
  uVar6 = (uint)(short)param_2[3];
  if ((uVar6 & 8) == 0) {
    if ((param_2[1] < 1) && (param_2[0x10] < 1)) {
      gp = 0x80b00;
      return 0;
    }
    pcVar4 = (code *)param_2[0xb];
    if (pcVar4 == (code *)0x0) {
      gp = 0x80b00;
      return 0;
    }
    uVar7 = *param_1;
    *param_1 = 0;
    if ((int)(uVar6 << 0x13) < 0) {
      iVar3 = param_2[0x15];
    }
    else {
      iVar3 = (*pcVar4)(param_1,param_2[8],0,1);
      if ((iVar3 == -1) && (uVar6 = *param_1, uVar6 != 0)) {
        if ((uVar6 == 0x1d) || (uVar6 == 0x16)) {
          *param_1 = uVar7;
          gp = 0x80b00;
          return 0;
        }
LAB_ram_800379fe:
        uVar1 = *(ushort *)(param_2 + 3);
        goto LAB_ram_80037a06;
      }
    }
    if (((*(ushort *)(param_2 + 3) & 4) != 0) && (iVar3 = iVar3 - param_2[1], param_2[0xd] != 0)) {
      iVar3 = iVar3 - param_2[0x10];
    }
    iVar3 = (*(code *)param_2[0xb])(param_1,param_2[8],iVar3,0);
    uVar1 = *(ushort *)(param_2 + 3);
    if ((iVar3 == -1) && ((0x1d < *param_1 || ((0x20400001U >> (*param_1 & 0x1f) & 1) == 0)))) {
LAB_ram_80037a06:
      *(ushort *)(param_2 + 3) = uVar1 | 0x40;
      gp = 0x80b00;
      return 0xffffffff;
    }
    param_2[1] = 0;
    *param_2 = param_2[4];
    if (((int)((uint)uVar1 << 0x13) < 0) && ((iVar3 != -1 || (*param_1 == 0)))) {
      param_2[0x15] = iVar3;
    }
    piVar2 = (int *)param_2[0xd];
    *param_1 = uVar7;
    if (piVar2 != (int *)0x0) {
      if (piVar2 != param_2 + 0x11) {
        FUN_ram_80037de0(param_1);
      }
      param_2[0xd] = 0;
    }
  }
  else {
    iVar3 = param_2[4];
    if (iVar3 != 0) {
      iVar8 = *param_2;
      *param_2 = iVar3;
      iVar8 = iVar8 - iVar3;
      iVar5 = 0;
      if ((uVar6 & 3) == 0) {
        iVar5 = param_2[5];
      }
      param_2[2] = iVar5;
      for (; 0 < iVar8; iVar8 = iVar8 - iVar5) {
        iVar5 = (*(code *)param_2[10])(param_1,param_2[8],iVar3,iVar8);
        if (iVar5 < 1) goto LAB_ram_800379fe;
        iVar3 = iVar3 + iVar5;
      }
    }
  }
  return 0;
}



/* ram:80037a22 FUN_ram_80037a22 */

undefined4 FUN_ram_80037a22(int param_1,undefined *param_2)

{
  undefined4 uVar1;
  
  gp = 0x80b00;
  if (*(int *)(param_2 + 0x10) == 0) {
    return 0;
  }
  if ((param_1 != 0) && (*(int *)(param_1 + 0x18) == 0)) {
    FUN_ram_80037b42();
  }
  if (param_2 == &DAT_ram_8003c580) {
    param_2 = *(undefined **)(param_1 + 4);
  }
  else if (param_2 == &DAT_ram_8003c560) {
    param_2 = *(undefined **)(param_1 + 8);
  }
  else if (param_2 == &DAT_ram_8003c540) {
    param_2 = *(undefined **)(param_1 + 0xc);
  }
  if (*(short *)(param_2 + 0xc) != 0) {
    uVar1 = FUN_ram_800378e8(param_1);
    return uVar1;
  }
  return 0;
}



/* ram:80037a88 FUN_ram_80037a88 */

void FUN_ram_80037a88(undefined4 *param_1,undefined2 param_2,undefined2 param_3)

{
  gp = 0x80b00;
  *(undefined2 *)(param_1 + 3) = param_2;
  *(undefined2 *)((int)param_1 + 0xe) = param_3;
  *param_1 = 0;
  param_1[1] = 0;
  param_1[2] = 0;
  param_1[0x19] = 0;
  param_1[4] = 0;
  param_1[5] = 0;
  param_1[6] = 0;
  FUN_ram_80024cb6(param_1 + 0x17,0,8);
  param_1[9] = FUN_ram_80038396;
  param_1[10] = &DAT_ram_800383c6;
  param_1[0xb] = FUN_ram_80038414;
  param_1[8] = param_1;
  param_1[0xc] = &LAB_ram_8003844a;
  return;
}



/* ram:80037afc FUN_ram_80037afc */

undefined4 * FUN_ram_80037afc(undefined4 param_1,int param_2)

{
  int iVar1;
  undefined4 *puVar2;
  
  gp = 0x80b00;
  iVar1 = (param_2 + -1) * 0x68;
  puVar2 = (undefined4 *)FUN_ram_80037e82(param_1,iVar1 + 0x74);
  if (puVar2 != (undefined4 *)0x0) {
    *puVar2 = 0;
    puVar2[1] = param_2;
    puVar2[2] = puVar2 + 3;
    FUN_ram_80024cb6(puVar2 + 3,0,iVar1 + 0x68);
  }
  return puVar2;
}



/* ram:80037b42 FUN_ram_80037b42 */

void FUN_ram_80037b42(undefined *param_1)

{
  undefined *puVar1;
  undefined4 uVar2;
  
  gp = 0x80b00;
  if (*(int *)(param_1 + 0x18) == 0) {
    *(undefined ***)(param_1 + 0x28) = &PTR_DAT_ram_800385b7_ram_80037af2;
    puVar1 = PTR_DAT_ram_0008050c_ram_8003c8a0;
    *(undefined4 *)(param_1 + 0x48) = 0;
    *(undefined4 *)(param_1 + 0x4c) = 0;
    *(undefined4 *)(param_1 + 0x50) = 0;
    if (param_1 == puVar1) {
      *(undefined4 *)(param_1 + 0x18) = 1;
    }
    uVar2 = FUN_ram_80037bb2(param_1);
    *(undefined4 *)(param_1 + 4) = uVar2;
    uVar2 = FUN_ram_80037bb2(param_1);
    *(undefined4 *)(param_1 + 8) = uVar2;
    uVar2 = FUN_ram_80037bb2(param_1);
    *(undefined4 *)(param_1 + 0xc) = uVar2;
    FUN_ram_80037a88(*(undefined4 *)(param_1 + 4),4,0);
    FUN_ram_80037a88(*(undefined4 *)(param_1 + 8),9,1);
    FUN_ram_80037a88(*(undefined4 *)(param_1 + 0xc),0x12,2);
    *(undefined4 *)(param_1 + 0x18) = 1;
    return;
  }
  return;
}



/* ram:80037bb2 FUN_ram_80037bb2 */

undefined4 * FUN_ram_80037bb2(undefined4 *param_1)

{
  undefined *puVar1;
  undefined4 *puVar2;
  int *piVar3;
  int iVar4;
  
  puVar1 = PTR_DAT_ram_0008050c_ram_8003c8a0;
  gp = 0x80b00;
  if (*(int *)(PTR_DAT_ram_0008050c_ram_8003c8a0 + 0x18) == 0) {
    FUN_ram_80037b42(PTR_DAT_ram_0008050c_ram_8003c8a0);
  }
  piVar3 = (int *)(puVar1 + 0x48);
  do {
    puVar2 = (undefined4 *)piVar3[2];
    iVar4 = piVar3[1];
    while (iVar4 = iVar4 + -1, -1 < iVar4) {
      if (*(short *)(puVar2 + 3) == 0) {
        puVar2[0x19] = 0;
        *puVar2 = 0;
        puVar2[1] = 0;
        puVar2[2] = 0;
        puVar2[3] = 0xffff0001;
        puVar2[4] = 0;
        puVar2[5] = 0;
        puVar2[6] = 0;
        FUN_ram_80024cb6(puVar2 + 0x17,0,8);
        puVar2[0xd] = 0;
        puVar2[0xe] = 0;
        puVar2[0x12] = 0;
        puVar2[0x13] = 0;
        gp = 0x80b00;
        return puVar2;
      }
      puVar2 = puVar2 + 0x1a;
    }
    if (*piVar3 == 0) {
      iVar4 = FUN_ram_80037afc(param_1,4);
      *piVar3 = iVar4;
      if (iVar4 == 0) {
        *param_1 = 0xc;
        return (undefined4 *)0x0;
      }
    }
    piVar3 = (int *)*piVar3;
  } while( true );
}



/* ram:80037c54 FUN_ram_80037c54 */

uint FUN_ram_80037c54(int param_1,code *param_2)

{
  int *piVar1;
  int iVar2;
  uint uVar3;
  uint uVar4;
  int iVar5;
  
  gp = 0x80b00;
  piVar1 = (int *)(param_1 + 0x48);
  uVar4 = 0;
  do {
    iVar2 = piVar1[2];
    iVar5 = piVar1[1];
    while (iVar5 = iVar5 + -1, -1 < iVar5) {
      if ((1 < *(ushort *)(iVar2 + 0xc)) && (*(short *)(iVar2 + 0xe) != -1)) {
        uVar3 = (*param_2)(param_1,iVar2);
        uVar4 = uVar4 | uVar3;
      }
      iVar2 = iVar2 + 0x68;
    }
    piVar1 = (int *)*piVar1;
  } while (piVar1 != (int *)0x0);
  return uVar4;
}



/* ram:80037cbe FUN_ram_80037cbe */

undefined4 FUN_ram_80037cbe(undefined4 param_1,int param_2,undefined4 *param_3,uint *param_4)

{
  int iVar1;
  undefined4 uVar2;
  uint uVar3;
  undefined1 auStack_68 [4];
  uint uStack_64;
  
  gp = 0x80b00;
  if ((*(short *)(param_2 + 0xe) < 0) ||
     (iVar1 = FUN_ram_800384b4(param_1,(int)*(short *)(param_2 + 0xe),auStack_68), iVar1 < 0)) {
    uVar3 = *(ushort *)(param_2 + 0xc) & 0x80;
    if ((*(ushort *)(param_2 + 0xc) & 0x80) != 0) {
      uVar3 = 0;
      uVar2 = 0x40;
      goto LAB_ram_80037ce4;
    }
  }
  else {
    uVar3 = (uint)((uStack_64 & 0xf000) == 0x2000);
  }
  uVar2 = 0x400;
LAB_ram_80037ce4:
  *param_4 = uVar3;
  *param_3 = uVar2;
  return 0;
}



/* ram:80037d1a FUN_ram_80037d1a */

void FUN_ram_80037d1a(int param_1,int *param_2)

{
  ushort uVar1;
  int iVar2;
  int iStack_28;
  int aiStack_24 [4];
  
  gp = 0x80b00;
  if ((*(ushort *)(param_2 + 3) & 2) == 0) {
    uVar1 = FUN_ram_80037cbe(param_1,param_2,&iStack_28,aiStack_24);
    iVar2 = FUN_ram_80037e82(param_1,iStack_28);
    if (iVar2 != 0) {
      *(undefined ***)(param_1 + 0x28) = &PTR_DAT_ram_800385b7_ram_80037af2;
      *param_2 = iVar2;
      param_2[4] = iVar2;
      *(ushort *)(param_2 + 3) = *(ushort *)(param_2 + 3) | 0x80;
      param_2[5] = iStack_28;
      if ((aiStack_24[0] != 0) &&
         (iVar2 = FUN_ram_800384e6(param_1,(int)*(short *)((int)param_2 + 0xe)), iVar2 != 0)) {
        *(ushort *)(param_2 + 3) = *(ushort *)(param_2 + 3) & 0xfffc | 1;
      }
      *(ushort *)(param_2 + 3) = *(ushort *)(param_2 + 3) | uVar1;
      gp = 0x80b00;
      return;
    }
    if ((*(ushort *)(param_2 + 3) & 0x200) != 0) {
      gp = 0x80b00;
      return;
    }
    *(ushort *)(param_2 + 3) = *(ushort *)(param_2 + 3) & 0xfffc | 2;
  }
  *param_2 = (int)param_2 + 0x47;
  param_2[4] = (int)param_2 + 0x47;
  param_2[5] = 1;
  return;
}



/* ram:80037dbe FUN_ram_80037dbe */

void FUN_ram_80037dbe(undefined4 param_1)

{
  gp = 0x80b00;
  FUN_ram_80037e82(DAT_ram_0008058c,param_1);
  return;
}



/* ram:80037dc6 FUN_ram_80037dc6 */

char * FUN_ram_80037dc6(char *param_1,char param_2,int param_3)

{
  char *pcVar1;
  
  gp = 0x80b00;
  pcVar1 = param_1 + param_3;
  while( true ) {
    if (param_1 == pcVar1) {
      return (char *)0x0;
    }
    if (*param_1 == param_2) break;
    param_1 = param_1 + 1;
  }
  gp = 0x80b00;
  return param_1;
}



/* ram:80037de0 FUN_ram_80037de0 */

void FUN_ram_80037de0(undefined4 *param_1,int param_2)

{
  int *piVar1;
  int *piVar2;
  int iVar3;
  int *piVar4;
  int *piVar5;
  int iVar6;
  
  gp = 0x80b00;
  if (param_2 == 0) {
    return;
  }
  piVar1 = (int *)(param_2 - 4);
  if (*(int *)(param_2 + -4) < 0) {
    piVar1 = (int *)((int)piVar1 + *(int *)(param_2 + -4));
  }
  FUN_ram_8003854a();
  if (DAT_ram_0008d32c == (int *)0x0) {
    piVar1[1] = 0;
    DAT_ram_0008d32c = piVar1;
  }
  else {
    piVar5 = DAT_ram_0008d32c;
    if (piVar1 < DAT_ram_0008d32c) {
      if (DAT_ram_0008d32c == (int *)((int)piVar1 + *piVar1)) {
        iVar3 = *DAT_ram_0008d32c;
        DAT_ram_0008d32c = (int *)DAT_ram_0008d32c[1];
        *piVar1 = iVar3 + *piVar1;
      }
      piVar1[1] = (int)DAT_ram_0008d32c;
      DAT_ram_0008d32c = piVar1;
    }
    else {
      do {
        piVar4 = piVar5;
        piVar5 = (int *)piVar4[1];
        if (piVar5 == (int *)0x0) break;
      } while (piVar5 <= piVar1);
      piVar2 = (int *)((int)piVar4 + *piVar4);
      if (piVar2 == piVar1) {
        iVar3 = *piVar4 + *piVar1;
        *piVar4 = iVar3;
        if (piVar5 == (int *)((int)piVar4 + iVar3)) {
          iVar6 = piVar5[1];
          *piVar4 = iVar3 + *piVar5;
          piVar4[1] = iVar6;
        }
      }
      else if (piVar1 < piVar2) {
        *param_1 = 0xc;
      }
      else {
        if (piVar5 == (int *)((int)piVar1 + *piVar1)) {
          iVar3 = *piVar5;
          piVar5 = (int *)piVar5[1];
          *piVar1 = iVar3 + *piVar1;
        }
        piVar1[1] = (int)piVar5;
        piVar4[1] = (int)piVar1;
      }
    }
  }
  FUN_ram_8003854c();
  return;
}



/* ram:80037e82 FUN_ram_80037e82 */

uint * FUN_ram_80037e82(undefined4 *param_1,uint param_2)

{
  uint *puVar1;
  uint uVar2;
  uint *puVar3;
  int iVar4;
  uint *puVar5;
  uint uVar6;
  
  gp = 0x80b00;
  uVar2 = (param_2 + 3 & 0xfffffffc) + 8;
  if (uVar2 < 0xc) {
    uVar2 = 0xc;
  }
  else if ((int)uVar2 < 0) goto LAB_ram_80037ee4;
  if (param_2 <= uVar2) {
    FUN_ram_8003854a(param_1);
    puVar3 = DAT_ram_0008d32c;
    puVar5 = DAT_ram_0008d32c;
    do {
      puVar1 = puVar3;
      if (puVar1 == (uint *)0x0) {
        if (DAT_ram_0008d328 == 0) {
          DAT_ram_0008d328 = FUN_ram_800382c8(param_1,0);
        }
        puVar3 = (uint *)FUN_ram_800382c8(param_1,uVar2);
        if ((puVar3 == (uint *)0xffffffff) ||
           ((puVar1 = (uint *)((int)puVar3 + 3U & 0xfffffffc), puVar3 != puVar1 &&
            (iVar4 = FUN_ram_800382c8(param_1,(int)puVar1 - (int)puVar3), iVar4 == -1)))) {
          *param_1 = 0xc;
          FUN_ram_8003854c(param_1);
          gp = 0x80b00;
          return (uint *)0x0;
        }
LAB_ram_80037f0c:
        *puVar1 = uVar2;
        puVar3 = DAT_ram_0008d32c;
LAB_ram_80037f1a:
        DAT_ram_0008d32c = puVar3;
        FUN_ram_8003854c(param_1);
        puVar5 = puVar1 + 1;
        puVar3 = (uint *)((int)puVar1 + 0xbU & 0xfffffff8);
        if (puVar3 != puVar5) {
          *(int *)((int)puVar1 + ((int)puVar3 - (int)puVar5)) = (int)puVar5 - (int)puVar3;
          gp = 0x80b00;
          return puVar3;
        }
        gp = 0x80b00;
        return puVar3;
      }
      uVar6 = *puVar1 - uVar2;
      if (-1 < (int)uVar6) {
        if (uVar6 < 0xc) {
          puVar3 = (uint *)puVar1[1];
          if (puVar5 != puVar1) {
            puVar5[1] = puVar1[1];
            puVar3 = DAT_ram_0008d32c;
          }
          goto LAB_ram_80037f1a;
        }
        *puVar1 = uVar6;
        puVar1 = (uint *)((int)puVar1 + uVar6);
        goto LAB_ram_80037f0c;
      }
      puVar3 = (uint *)puVar1[1];
      puVar5 = puVar1;
    } while( true );
  }
LAB_ram_80037ee4:
  *param_1 = 0xc;
  return (uint *)0x0;
}



/* ram:80037f5a FUN_ram_80037f5a */

undefined4
FUN_ram_80037f5a(undefined4 param_1,uint *param_2,uint *param_3,undefined4 param_4,code *param_5)

{
  int iVar1;
  undefined4 uVar2;
  int iVar3;
  uint uVar4;
  uint uVar5;
  int iVar6;
  
  gp = 0x80b00;
  uVar5 = param_2[4];
  if ((int)param_2[4] < (int)param_2[2]) {
    uVar5 = param_2[2];
  }
  *param_3 = uVar5;
  if (*(char *)((int)param_2 + 0x43) != '\0') {
    *param_3 = uVar5 + 1;
  }
  if ((*param_2 & 0x20) != 0) {
    *param_3 = *param_3 + 2;
  }
  if ((*param_2 & 6) == 0) {
    iVar1 = 0;
    while( true ) {
      if ((int)(param_2[3] - *param_3) <= iVar1) break;
      iVar6 = (*param_5)(param_1,param_4,(int)param_2 + 0x19,1);
      if (iVar6 == -1) goto LAB_ram_8003801e;
      iVar1 = iVar1 + 1;
    }
  }
  uVar4 = (uint)(*(char *)((int)param_2 + 0x43) != '\0');
  uVar5 = uVar4;
  if ((*param_2 & 0x20) != 0) {
    *(undefined1 *)((int)param_2 + uVar4 + 0x43) = 0x30;
    uVar5 = uVar4 + 2;
    *(undefined1 *)((int)param_2 + uVar4 + 0x44) = *(undefined1 *)((int)param_2 + 0x45);
  }
  iVar1 = (*param_5)(param_1,param_4,(int)param_2 + 0x43,uVar5);
  if (iVar1 == -1) {
LAB_ram_8003801e:
    uVar2 = 0xffffffff;
  }
  else {
    iVar1 = 0;
    if (((*param_2 & 6) == 4) && (iVar1 = param_2[3] - *param_3, iVar1 < 0)) {
      iVar1 = 0;
    }
    if ((int)param_2[4] < (int)param_2[2]) {
      iVar1 = iVar1 + (param_2[2] - param_2[4]);
    }
    for (iVar6 = 0; iVar1 != iVar6; iVar6 = iVar6 + 1) {
      iVar3 = (*param_5)(param_1,param_4,(int)param_2 + 0x1a,1);
      if (iVar3 == -1) goto LAB_ram_8003801e;
    }
    uVar2 = 0;
  }
  return uVar2;
}



/* ram:8003806a FUN_ram_8003806a */

uint FUN_ram_8003806a(undefined4 param_1,uint *param_2,undefined4 param_3,code *param_4,int *param_5
                     )

{
  bool bVar1;
  byte bVar2;
  char *pcVar3;
  int iVar4;
  int iVar5;
  char *pcVar6;
  undefined1 uVar7;
  uint uVar8;
  uint uVar9;
  undefined4 uVar10;
  uint uVar11;
  uint *puVar12;
  undefined4 *puVar13;
  char *pcVar14;
  uint uStack_24;
  
  gp = 0x80b00;
  bVar2 = (byte)param_2[6];
  if (0x78 < bVar2) {
switchD_ram_800380ce_caseD_65:
    *(byte *)((int)param_2 + 0x42) = bVar2;
LAB_ram_800380e2:
    pcVar6 = (char *)((int)param_2 + 0x42);
    uVar11 = 1;
LAB_ram_8003827a:
    param_2[4] = uVar11;
    *(undefined1 *)((int)param_2 + 0x43) = 0;
    goto LAB_ram_800381a8;
  }
  pcVar6 = (char *)((int)param_2 + 0x43);
  if (bVar2 < 99) {
    if (bVar2 == 0) {
LAB_ram_80038256:
      param_2[4] = 0;
      goto LAB_ram_800381a8;
    }
    if (bVar2 != 0x58) goto switchD_ram_800380ce_caseD_65;
    pcVar14 = "0123456789ABCDEF";
    uVar7 = 0x58;
  }
  else {
    switch(bVar2) {
    case 99:
      uVar10 = *(undefined4 *)*param_5;
      *param_5 = (int)((undefined4 *)*param_5 + 1);
      *(char *)((int)param_2 + 0x42) = (char)uVar10;
      goto LAB_ram_800380e2;
    case 100:
    case 0x69:
      uVar9 = *param_2;
      puVar12 = (uint *)*param_5;
      if ((uVar9 & 0x80) == 0) {
        uVar11 = *puVar12;
        *param_5 = (int)(puVar12 + 1);
        if ((uVar9 & 0x40) != 0) {
          uVar11 = (uint)(short)uVar11;
        }
      }
      else {
        uVar11 = *puVar12;
        *param_5 = (int)(puVar12 + 1);
      }
      if ((int)uVar11 < 0) {
        uVar11 = -uVar11;
        *(undefined1 *)((int)param_2 + 0x43) = 0x2d;
      }
      pcVar14 = "0123456789ABCDEF";
      uVar9 = 10;
      goto LAB_ram_80038156;
    default:
      goto switchD_ram_800380ce_caseD_65;
    case 0x6e:
      uVar9 = *param_2;
      puVar13 = (undefined4 *)*param_5;
      uVar11 = param_2[5];
      if ((uVar9 & 0x80) == 0) {
        *param_5 = (int)(puVar13 + 1);
        puVar12 = (uint *)*puVar13;
        if ((uVar9 & 0x40) != 0) {
          *(short *)puVar12 = (short)uVar11;
          goto LAB_ram_80038256;
        }
      }
      else {
        *param_5 = (int)(puVar13 + 1);
        puVar12 = (uint *)*puVar13;
      }
      *puVar12 = uVar11;
      goto LAB_ram_80038256;
    case 0x6f:
    case 0x75:
      uVar11 = *(uint *)*param_5;
      if (((*param_2 & 0x80) == 0) && ((*param_2 & 0x40) != 0)) {
        uVar11 = uVar11 & 0xffff;
      }
      *param_5 = (int)((uint *)*param_5 + 1);
      pcVar14 = "0123456789ABCDEF";
      if (bVar2 == 0x6f) {
        uVar9 = 8;
      }
      else {
        uVar9 = 10;
      }
      goto LAB_ram_80038152;
    case 0x70:
      *param_2 = *param_2 | 0x20;
    case 0x78:
      uVar7 = 0x78;
      pcVar14 = "0123456789abcdef";
      break;
    case 0x73:
      puVar13 = (undefined4 *)*param_5;
      uVar11 = param_2[1];
      *param_5 = (int)(puVar13 + 1);
      pcVar6 = (char *)*puVar13;
      iVar4 = FUN_ram_80037dc6(pcVar6,0,uVar11);
      if (iVar4 != 0) {
        param_2[1] = iVar4 - (int)pcVar6;
      }
      uVar11 = param_2[1];
      goto LAB_ram_8003827a;
    }
  }
  *(undefined1 *)((int)param_2 + 0x45) = uVar7;
  uVar9 = *param_2;
  uVar11 = *(uint *)*param_5;
  if (((uVar9 & 0x80) == 0) && ((uVar9 & 0x40) != 0)) {
    uVar11 = uVar11 & 0xffff;
  }
  *param_5 = (int)((uint *)*param_5 + 1);
  if ((uVar9 & 1) != 0) {
    *param_2 = uVar9 | 0x20;
  }
  if (uVar11 == 0) {
    *param_2 = *param_2 & 0xffffffdf;
  }
  uVar9 = 0x10;
LAB_ram_80038152:
  *(undefined1 *)((int)param_2 + 0x43) = 0;
LAB_ram_80038156:
  uVar8 = param_2[1];
  param_2[2] = uVar8;
  pcVar3 = pcVar6;
  if (((int)uVar8 < 0) || (*param_2 = *param_2 & 0xfffffffb, uVar8 != 0 || uVar11 != 0)) {
    do {
      pcVar3 = pcVar3 + -1;
      *pcVar3 = pcVar14[uVar11 % uVar9];
      bVar1 = uVar9 <= uVar11;
      uVar11 = uVar11 / uVar9;
    } while (bVar1);
  }
  if (((uVar9 == 8) && ((*param_2 & 1) != 0)) && ((int)param_2[1] <= (int)param_2[4])) {
    pcVar3[-1] = '0';
    pcVar3 = pcVar3 + -1;
  }
  param_2[4] = (int)pcVar6 - (int)pcVar3;
  pcVar6 = pcVar3;
LAB_ram_800381a8:
  iVar4 = FUN_ram_80037f5a(param_1,param_2,&uStack_24,param_3,param_4);
  if ((iVar4 == -1) || (iVar4 = (*param_4)(param_1,param_3,pcVar6,param_2[4]), iVar4 == -1)) {
LAB_ram_800381bc:
    uVar11 = 0xffffffff;
  }
  else {
    if ((*param_2 & 2) != 0) {
      for (iVar4 = 0; iVar4 < (int)(param_2[3] - uStack_24); iVar4 = iVar4 + 1) {
        iVar5 = (*param_4)(param_1,param_3,(int)param_2 + 0x19,1);
        if (iVar5 == -1) goto LAB_ram_800381bc;
      }
    }
    uVar11 = param_2[3];
    if ((int)param_2[3] < (int)uStack_24) {
      uVar11 = uStack_24;
    }
  }
  return uVar11;
}



/* ram:800382c8 FUN_ram_800382c8 */

void FUN_ram_800382c8(int *param_1,undefined4 param_2)

{
  int iVar1;
  
  gp = 0x80b00;
  DAT_ram_0008d330 = 0;
  iVar1 = FUN_ram_80038582(param_2);
  if ((iVar1 == -1) && (DAT_ram_0008d330 != 0)) {
    *param_1 = DAT_ram_0008d330;
  }
  return;
}



/* ram:800382f6 FUN_ram_800382f6 */

undefined4 FUN_ram_800382f6(undefined4 *param_1,uint param_2)

{
  undefined4 uVar1;
  code *pcVar2;
  undefined4 *puVar3;
  
  gp = 0x80b00;
  if (0x1f < param_2) {
    *param_1 = 0x16;
    return 0xffffffff;
  }
  if (param_1[0x11] != 0) {
    puVar3 = (undefined4 *)(param_1[0x11] + param_2 * 4);
    pcVar2 = (code *)*puVar3;
    if (pcVar2 != (code *)0x0) {
      if (pcVar2 != (code *)&UNK_ram_00000001) {
        if (pcVar2 == (code *)0xffffffff) {
          *param_1 = 0x16;
          gp = 0x80b00;
          return 1;
        }
        *puVar3 = 0;
        (*pcVar2)(param_2);
      }
      gp = 0x80b00;
      return 0;
    }
  }
  uVar1 = thunk_FUN_ram_800352f8(param_1);
  uVar1 = FUN_ram_80038360(param_1,uVar1,param_2);
  return uVar1;
}



/* ram:80038356 FUN_ram_80038356 */

void FUN_ram_80038356(undefined4 param_1)

{
  gp = 0x80b00;
  FUN_ram_800382f6(DAT_ram_0008058c,param_1);
  return;
}



/* ram:80038360 FUN_ram_80038360 */

void FUN_ram_80038360(int *param_1,undefined4 param_2,undefined4 param_3)

{
  int iVar1;
  
  gp = 0x80b00;
  DAT_ram_0008d330 = 0;
  iVar1 = FUN_ram_800352fc(param_2,param_3);
  if ((iVar1 == -1) && (DAT_ram_0008d330 != 0)) {
    *param_1 = DAT_ram_0008d330;
  }
  return;
}



/* ram:80038392 thunk_FUN_ram_800352f8 */

undefined4 thunk_FUN_ram_800352f8(void)

{
  gp = 0x80b00;
  return 1;
}



/* ram:80038396 FUN_ram_80038396 */

void FUN_ram_80038396(undefined4 param_1,int param_2)

{
  int iVar1;
  
  gp = 0x80b00;
  iVar1 = FUN_ram_8003854e(param_1,(int)*(short *)(param_2 + 0xe));
  if (iVar1 < 0) {
    *(ushort *)(param_2 + 0xc) = *(ushort *)(param_2 + 0xc) & 0xefff;
  }
  else {
    *(int *)(param_2 + 0x54) = *(int *)(param_2 + 0x54) + iVar1;
  }
  return;
}



/* ram:80038414 FUN_ram_80038414 */

void FUN_ram_80038414(undefined4 param_1,int param_2)

{
  int iVar1;
  
  gp = 0x80b00;
  iVar1 = FUN_ram_80038516(param_1,(int)*(short *)(param_2 + 0xe));
  if (iVar1 == -1) {
    *(ushort *)(param_2 + 0xc) = *(ushort *)(param_2 + 0xc) & 0xefff;
  }
  else {
    *(ushort *)(param_2 + 0xc) = *(ushort *)(param_2 + 0xc) | 0x1000;
    *(int *)(param_2 + 0x54) = iVar1;
  }
  return;
}



/* ram:80038450 FUN_ram_80038450 */

void FUN_ram_80038450(int *param_1,undefined4 param_2,undefined4 param_3,undefined4 param_4)

{
  int iVar1;
  
  gp = 0x80b00;
  DAT_ram_0008d330 = 0;
  iVar1 = FUN_ram_800338fe(param_2,param_3,param_4);
  if ((iVar1 == -1) && (DAT_ram_0008d330 != 0)) {
    *param_1 = DAT_ram_0008d330;
  }
  return;
}



/* ram:80038484 FUN_ram_80038484 */

void FUN_ram_80038484(int *param_1,undefined4 param_2)

{
  int iVar1;
  
  gp = 0x80b00;
  DAT_ram_0008d330 = 0;
  iVar1 = FUN_ram_800352f0(param_2);
  if ((iVar1 == -1) && (DAT_ram_0008d330 != 0)) {
    *param_1 = DAT_ram_0008d330;
  }
  return;
}



/* ram:800384b4 FUN_ram_800384b4 */

void FUN_ram_800384b4(int *param_1,undefined4 param_2,undefined4 param_3)

{
  int iVar1;
  
  gp = 0x80b00;
  DAT_ram_0008d330 = 0;
  iVar1 = FUN_ram_80035308(param_2,param_3);
  if ((iVar1 == -1) && (DAT_ram_0008d330 != 0)) {
    *param_1 = DAT_ram_0008d330;
  }
  return;
}



/* ram:800384e6 FUN_ram_800384e6 */

void FUN_ram_800384e6(int *param_1,undefined4 param_2)

{
  int iVar1;
  
  gp = 0x80b00;
  DAT_ram_0008d330 = 0;
  iVar1 = FUN_ram_800352f4(param_2);
  if ((iVar1 == -1) && (DAT_ram_0008d330 != 0)) {
    *param_1 = DAT_ram_0008d330;
  }
  return;
}



/* ram:80038516 FUN_ram_80038516 */

void FUN_ram_80038516(int *param_1,undefined4 param_2,undefined4 param_3,undefined4 param_4)

{
  int iVar1;
  
  gp = 0x80b00;
  DAT_ram_0008d330 = 0;
  iVar1 = FUN_ram_80035300(param_2,param_3,param_4);
  if ((iVar1 == -1) && (DAT_ram_0008d330 != 0)) {
    *param_1 = DAT_ram_0008d330;
  }
  return;
}



/* ram:8003854a FUN_ram_8003854a */

void FUN_ram_8003854a(void)

{
  gp = 0x80b00;
  return;
}



/* ram:8003854c FUN_ram_8003854c */

void FUN_ram_8003854c(void)

{
  gp = 0x80b00;
  return;
}



/* ram:8003854e FUN_ram_8003854e */

void FUN_ram_8003854e(int *param_1,undefined4 param_2,undefined4 param_3,undefined4 param_4)

{
  int iVar1;
  
  gp = 0x80b00;
  DAT_ram_0008d330 = 0;
  iVar1 = FUN_ram_80035304(param_2,param_3,param_4);
  if ((iVar1 == -1) && (DAT_ram_0008d330 != 0)) {
    *param_1 = DAT_ram_0008d330;
  }
  return;
}



/* ram:80038582 FUN_ram_80038582 */

undefined * FUN_ram_80038582(int param_1)

{
  undefined *puVar1;
  
  puVar1 = DAT_ram_0008d334;
  gp = 0x80b00;
  if (DAT_ram_0008d334 != (undefined *)0x0) {
    DAT_ram_0008d334 = DAT_ram_0008d334 + param_1;
    return puVar1;
  }
  DAT_ram_0008d334 = &DAT_ram_00098c00 + param_1;
  return &DAT_ram_00098c00;
}



/* ram:800385a8 FUN_ram_800385a8 */

void FUN_ram_800385a8(void)

{
  do {
                    /* WARNING: Do nothing block with infinite loop */
  } while( true );
}



/* ram:80038abe FUN_ram_80038abe */

void FUN_ram_80038abe(void)

{
  gp = 0x80b00;
  (*(code *)0x0)();
  return;
}



/* Exported 379 functions. Unavailable 0. */
