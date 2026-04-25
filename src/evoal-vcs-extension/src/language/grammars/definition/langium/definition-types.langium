import '../../base/langium/model-types'
import '../../base/langium/types-types'

/**
 * A definition module.
 */
interface DefinitionModule extends Module {
    /**
     * All defined enums.
     */
    enums : EnumDefinition[];

    /**
     * All defined classes
     */
    classes : ClassDefinition[];

    /**
     * All defined functions.
     */
    functions : FunctionDefinition[];

    /**
     * All defined constant values.
     */
    constants : ConstantDefinition[];
}
