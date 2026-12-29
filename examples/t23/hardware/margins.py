"""Illustrative fixed rail UART timing and LED loading scenarios. No hardware access."""
from itertools import product
from math import log
import csv
with open('timing.csv','w',newline='') as f:
 w=csv.writer(f)
 w.writerow(['baud','R1_ohm','driver_ohm','load_pF','t70_ns','time_fraction','within_quarter_bit'])
 for b,r,d,c in product([9600,115200,460800,1000000],[990,1010],[0,100],[20,100,500,2000,5000]):
  ns=-log(0.3)*(r+d)*c*1e-3
  q=ns*b*1e-9
  w.writerow([b,r,d,c,round(ns,3),round(q,5),q<=.25])
with open('indicator.csv','w',newline='') as f:
 w=csv.writer(f)
 w.writerow(['supply_V','led_Vf_V','R2_ohm','current_mA','R2_mW'])
 for v,vf,r in product([3.135,3.3,3.465],[1.7,2,2.2],[990,1010]):
  i=(v-vf)/r
  w.writerow([v,vf,r,round(1000*i,4),round(1000*i*i*r,4)])
