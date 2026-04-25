import '../../base/langium/model-types'
import '../../base/langium/types-types'

/**
 * Representation of a data description module.
 */
interface DataDescriptionModule extends Module, Constrained {
    /**
     * List of data type definitions, which can include base types and enumerations.
     */
    types: DataTypeDefinition[]

    /**
     * List of data descriptions.
     */
    descriptions: DataDescription[]
}