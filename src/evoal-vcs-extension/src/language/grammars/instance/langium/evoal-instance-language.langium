grammar InstanceLanguage
import '../../base/langium/evoal-base-language'
import '../../base/langium/types-types'

entry InstanceModuleRule returns InstanceModule:
    {InstanceModule} (imports+=ImportRule )* 'instances' '=' '[' ('instance' instances+=InstanceLiteralRule  (',' 'instance' instances+=InstanceLiteralRule  )* )? ']' ';'  
;

interface InstanceModule{
    imports: Import[]
    instances: Instance[]
}

