#!/bin/sh
# Regenerates the CC0 MakeHuman student avatars into data/people/.
B=${BLENDER:-$HOME/tools/blender-4.2.3-linux-x64/blender}
OUT=${OUT:-$(cd "$(dirname "$0")/../../data/people" && pwd)}
cd "$(dirname "$0")"
run() { "$B" -b -P make.py -- "$1" 2>&1 | grep -E "EXPORTED|Error|Trace"; }
run '{"out":"'$OUT'/t1.glb","gender":1,"age":0.42,"muscle":0.55,"weight":0.45,"height":0.55,"race":{"african":0.05,"asian":0.05,"caucasian":0.9},"skin":"young_caucasian_male","eyes":"low-poly","eyebrows":"eyebrow001","eyelashes":"eyelashes01","hair":"short02","clothes":["male_casualsuit05","shoes01"],"tex":256}' &
run '{"out":"'$OUT'/f1.glb","gender":0,"age":0.42,"muscle":0.45,"weight":0.45,"height":0.5,"race":{"african":0.05,"asian":0.15,"caucasian":0.8},"skin":"young_caucasian_female","eyes":"low-poly","eyebrows":"eyebrow010","eyelashes":"eyelashes02","hair":"ponytail01","clothes":["male_casualsuit01","shoes02"],"tex":256}' &
run '{"out":"'$OUT'/m2.glb","gender":1,"age":0.4,"muscle":0.6,"weight":0.5,"height":0.6,"race":{"african":0.9,"asian":0.05,"caucasian":0.05},"skin":"young_african_male","eyes":"low-poly","eyebrows":"eyebrow002","eyelashes":"eyelashes01","hair":"short04","clothes":["male_casualsuit03","shoes03"],"tex":256}' &
run '{"out":"'$OUT'/f2.glb","gender":0,"age":0.4,"muscle":0.45,"weight":0.42,"height":0.45,"race":{"african":0.05,"asian":0.9,"caucasian":0.05},"skin":"young_asian_female","eyes":"low-poly","eyebrows":"eyebrow009","eyelashes":"eyelashes02","hair":"bob01","clothes":["male_casualsuit06","shoes05"],"tex":256}' &
wait
