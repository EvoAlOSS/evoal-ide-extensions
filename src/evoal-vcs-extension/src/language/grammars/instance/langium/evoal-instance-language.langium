grammar InstanceLanguage

import '../../base/langium/evoal-base-language';

import 'instance-types';

entry InstanceModuleRule returns InstanceModule:
    name = "unnamed" (imports+=ImportRule )* 'instances' '=' '['
        ('instance' instances+=InstanceLiteralRule  (',' 'instance' instances+=InstanceLiteralRule  )* )?
    ']' ';'  
;

