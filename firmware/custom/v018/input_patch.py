"""Checked instruction substitutions, relative to the XS117 application file."""
def patches():
    return [(0x7d6a,'efe02feb','input_rebuild',1),
            (0x6e04,'8347db00','input_layer_row',1),
            (0x6f28,'8347db00','input_event_row',1)]

def substitutions():
    # s10 is the live key cursor (= 0x836D0 + row*1512 + col*72).
    # It is reset each row at 7E4E and advanced once per slot at 8AD4.
    # lw a4,0(s10) ; andi a4,a4,1 ; j 7e68. Both edges from 7E68
    # independently overwrite a5. Preserve all FP/filter/RT comparisons.
    return [(0x7e56,'13078004','03270d00','scan cursor load'),
            (0x7e5a,'3307e902','13771700','scan presence bit'),
            (0x7e5e,'c2573e97','6f00a000','scan presence branch')]
