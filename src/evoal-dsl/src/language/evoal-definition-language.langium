grammar DefinitionLanguage
import 'evoal-base-language'
import 'model-types'

entry DefinitionModelRule returns DefinitionModule:
    (imports+=ImportRule )* 'module' name=QualifiedName  '{' ((types+=TypeDefinitionRule ) | (functions+=FunctionDefinitionRule ) | constants+=ConstantDefinitionRule  )*'}'  
;

interface DefinitionModule {
    imports: Import[]
    name:string
    types: TypeDefinition[]
    functions: FunctionDefinition[]
    constants:ConstantDefinition[]
}