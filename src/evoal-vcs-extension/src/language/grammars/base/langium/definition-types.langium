import 'types-types';
import 'expression-types'

/**
 * Something that has associated constraints.
 */
interface Constrained {
    /**
     * The constraints.
     */
	constraints: Expression[];
}

/**
 * Base class for all definitions.
 */
interface Definition extends Constrained {
    /**
     * Optional name of the definition.
     */
	name?: string
}

/**
 * A parameter definition.
 */
interface Parameter extends Definition {
    /**
     * The parameter type.
     */
	^type: Type;
}


/**
 * Definition of a function.
 */
interface FunctionDefinition extends Definition {
    /**
     * The function's return type.
     */
	^type: Type;

    /**
     * The parameters of the function.
     */
	parameters: Parameter[];
}

/**
 * A literal.
 */
interface LiteralDefinition extends ValueDefinition {
}

/**
 * Definition of a type with an optional scale.
 */
interface TypeDefinition extends Definition {
}

/**
 * A type definition with a scale.
 */
interface ScaledTypeDefinition extends TypeDefinition {
    /**
     * Scale of the type.
     */
	scale ?: ScaleType;
}

/**
 * A data description
 */
interface DataDescription extends DataTypeDefinition {
}

/**
 * Description of some base data.
 */
interface BaseDataDescription extends DataDescription {
    /**
     * The representation used for the data.
     */
	representation: RepresentationType;
}

/**
 * A structured data description (a class).
 */
interface StructuredDataDescription extends DataDescription {
    /**
     * The definition of the class.
     */
	^type: @ClassDefinition;
}

type RepresentationType = RepresentationType_Real | RepresentationType_Integer | RepresentationType_Boolean | RepresentationType_String;
type RepresentationType_Real = 'real';
type RepresentationType_Integer = 'integer';
type RepresentationType_Boolean = 'boolean';
type RepresentationType_String = 'string';

/**
 * Definition of a class.
 */
interface ClassDefinition extends TypeDefinition {
    /**
     * All attributes of the class.
     */
	attributes: AttributeDefinition[];
    
    /**
     * An optional super type.
     */
	superType?: @ClassDefinition;

    /**
     * Marks the class as abstract (an interface).
     */
	abstract: boolean;
}

/**
 * A class attribute.
 */
interface AttributeDefinition extends Definition {
    /**
     * The attributes type.
     */
	^type: Type;

    /**
     * An optional initialisation expression
     */
	initialisation?: Expression;

    /**
     * If the value of the attribute is optional.
     */
	optional: boolean;
}

/**
 * Definition of a data type.
 */
interface DataTypeDefinition extends ScaledTypeDefinition {
}

/**
 * An enum definition.
 */
interface EnumDefinition extends ScaledTypeDefinition {
    /**
     * All literals belonging to the enum.
     */
	literals: EnumLiteralDefinition[];
}

/**
 * An enum literal
 */
interface EnumLiteralDefinition extends LiteralDefinition {
}

/**
 * Definition of a constant.
 */
interface ConstantDefinition extends LiteralDefinition {
    /**
     * The type of the constant.
     */
	^type: Type;

    /**
     * The (constant) value.
     */
	value: Expression
}

/**
 * A data type type definition.
 */
interface DataTypeTypeDefinition extends DataTypeDefinition {
}

/**
 * A typed base data description.
 */
interface TypedBaseDataDescription extends BaseDataDescription {
    /**
     * The corresponding definition.
     */
	^type: @Definition;
}

/**
 * A base data description without an associated type.
 */
interface UntypedBaseDataDescription extends BaseDataDescription {
}

/**
 * Existing scales.
 */
type ScaleType = ScaleType_Nominal | ScaleType_Ordinal | ScaleType_Cardinal | ScaleType_Quotient | ScaleType_Unknown;
type ScaleType_Nominal = 'nominal';
type ScaleType_Ordinal = 'ordinal';
type ScaleType_Cardinal = 'cardinal';
type ScaleType_Quotient = 'quotient';
type ScaleType_Unknown = 'unknown';

/**
 * A definition that can be used a value.
 */
interface ValueDefinition extends Definition {
}
