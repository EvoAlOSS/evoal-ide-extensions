interface Type {
}

interface Import {
	language: string
	importedNamespace: string
}

interface BaseType extends Type {
}

interface DefinitionReference extends Type {
	definition: @Definition
}

interface LiteralType extends Type {
}

interface DataType extends Type {
}

interface StringType extends BaseType {
}

interface ExpressionType extends Type {
}

interface IntType extends BaseType {
}

interface RealType extends BaseType {
}

interface BooleanType extends BaseType {
}

interface VoidType extends BaseType {
}

interface ArrayType extends BaseType {
	elements: Type
}

type RepresentationType = RepresentationType_Real | RepresentationType_Integer | RepresentationType_Boolean | RepresentationType_String;
type RepresentationType_Real = 'real';
type RepresentationType_Integer = 'integer';
type RepresentationType_Boolean = 'boolean';
type RepresentationType_String = 'string';

interface FunctionDefinition extends Definition {
	^type: Type
	parameters: Parameter[]
}

interface Definition extends Constrained {
	name?: string
}

interface Constrained {
	constraints: Expression[]
}

interface Parameter extends Definition {
	^type: Type
}

interface LiteralDefinition extends Definition {
}

interface TypeDefinition extends Definition {
}

interface BaseDataDescription extends DataDescription {
	representation: RepresentationType
}

interface DataDescription extends DataTypeDefinition {
}

interface DataTypeDefinition extends TypeDefinition {
}

interface StructuredDataDescription extends DataDescription {
	^type: @ClassDefinition
}

interface ClassDefinition extends TypeDefinition {
	attributes: AttributeDefinition[]
	superType?: @ClassDefinition
	abstract: boolean
}

interface AttributeDefinition extends Definition {
	^type: Type
	initialisation?: Expression
	optional: boolean
}

interface EnumDefinition extends TypeDefinition, ScaledDefinition {
	literals: EnumLiteralDefinition[]
}

interface ScaledDefinition {
	scale: ScaleType
}

interface EnumLiteralDefinition extends LiteralDefinition {
}

interface ConstantDefinition extends LiteralDefinition {
	^type: Type
	value: Expression
}

type AddOrSubtractOperator = AddOrSubtractOperator_Add | AddOrSubtractOperator_Subtract;
type AddOrSubtractOperator_Add = '+';
type AddOrSubtractOperator_Subtract = '-';

type MultiplyDivideModuloOperator = MultiplyDivideModuloOperator_Multiply | MultiplyDivideModuloOperator_Divide | MultiplyDivideModuloOperator_Modulo;
type MultiplyDivideModuloOperator_Multiply = '*';
type MultiplyDivideModuloOperator_Divide = '/';
type MultiplyDivideModuloOperator_Modulo = '%';


type ComparisonOperator = ComparisonOperator_GreaterThan | ComparisonOperator_GreaterEqual | ComparisonOperator_Equal | ComparisonOperator_Unequal | ComparisonOperator_LessEqual | ComparisonOperator_LessThan;
type ComparisonOperator_GreaterThan = '>';
type ComparisonOperator_GreaterEqual = '>=';
type ComparisonOperator_Equal = '=';
type ComparisonOperator_Unequal = '!=';
type ComparisonOperator_LessEqual = '<=';
type ComparisonOperator_LessThan = '<';

type Factor = Factor_Yotta | Factor_Zetta | Factor_Exa | Factor_Peta | Factor_Tera | Factor_Giga | Factor_Mega | Factor_Kilo | Factor_Hecto | Factor_Deka | Factor_None | Factor_Deci | Factor_Centi | Factor_Milli | Factor_Micro | Factor_Nano | Factor_Piko | Factor_Femto | Factor_Atto | Factor_Zepto | Factor_Yocto;
type Factor_Yotta = 'Y';
type Factor_Zetta = 'Z';
type Factor_Exa = 'E';
type Factor_Peta = 'P';
type Factor_Tera = 'T';
type Factor_Giga = 'G';
type Factor_Mega = 'M';
type Factor_Kilo = 'k';
type Factor_Hecto = 'h';
type Factor_Deka = 'da';
type Factor_None = 'None';
type Factor_Deci = 'd';
type Factor_Centi = 'c';
type Factor_Milli = 'm';
type Factor_Micro = 'µ';
type Factor_Nano = 'n';
type Factor_Piko = 'p';
type Factor_Femto = 'f';
type Factor_Atto = 'a';
type Factor_Zepto = 'z';
type Factor_Yocto = 'y';

interface Expression {
}

interface OrExpression extends ReadExpression {
	subExpressions: XorExpression[]
}

interface ReadExpression extends Expression {
}

interface XorExpression extends ReadExpression {
	subExpressions: AndExpression[]
}

interface AndExpression extends ReadExpression {
	subExpressions: NotExpression[]
}

interface NotExpression extends ReadExpression {
	negated: boolean
	operand: ComparisonExpression
}

interface ComparisonExpression extends ReadExpression {
	leftOperand: AddOrSubtractExpression
	comparison: PartialComparisonExpression[]
}

interface AddOrSubtractExpression extends ReadExpression {
	leftOperand: MultiplyDivideModuloExpression
	operators: AddOrSubtractOperator[]
	operands: MultiplyDivideModuloExpression[]
}

interface MultiplyDivideModuloExpression extends ReadExpression {
	leftOperand: PowerOfExpression
	operators: MultiplyDivideModuloOperator[]
	operands: PowerOfExpression[]
}

interface PowerOfExpression extends ReadExpression {
	leftOperand: UnaryAddOrSubtractExpression
	rightOperand?: PowerOfExpression
}

interface UnaryAddOrSubtractExpression extends ReadExpression {
	operators: AddOrSubtractOperator[]
	subExpression: ReadExpression
}

interface PartialComparisonExpression extends ReadExpression {
	operator: ComparisonOperator
	subExpression: AddOrSubtractExpression
}

interface List extends ReadExpression {
	values: ReadExpression[]
}

interface Parantheses extends ReadExpression {
	subExpression: Expression
}

interface Call extends ReadExpression {
	function?: @FunctionDefinition
	parameters: Expression[]
}

interface ConstantExpression extends ReadExpression {
}

interface LiteralDefinitionReference extends ValueReference {
	definition?: @LiteralDefinition
}

interface EnumLiteralDefinitionReference extends ValueReference {
	definition?: @EnumLiteralDefinition
}

interface ValueReference extends ConstantExpression {
}

interface TypeDefinitionReference extends ValueReference {
	definition?: @TypeDefinition
}

interface Literal extends ConstantExpression {
}

interface Instance extends Literal {
	definition: @ClassDefinition
	attributes: Attribute[]
}

interface Attribute {
	definition?: @AttributeDefinition
	value?: Expression
}

interface NumberLiteral extends Literal {
	factor: Factor
}

interface RealLiteral extends NumberLiteral {
	literal: number
}

interface IntegerLiteral extends NumberLiteral {
	literal: number
}

interface StringLiteral extends Literal {
	literal: string
}

interface BooleanLiteral extends Literal {
	literal: boolean
}

type ScaleType = ScaleType_Nominal | ScaleType_Ordinal | ScaleType_Cardinal | ScaleType_Quotient | ScaleType_Unknown;
type ScaleType_Nominal = 'nominal';
type ScaleType_Ordinal = 'ordinal';
type ScaleType_Cardinal = 'cardinal';
type ScaleType_Quotient = 'quotient';
type ScaleType_Unknown = 'unknown';

interface DataTypeTypeDefinition extends DataTypeDefinition, ScaledDefinition {
}

interface TypedBaseDataDescription extends BaseDataDescription {
	^type: @Definition
}

interface UntypedBaseDataDescription extends BaseDataDescription, ScaledDefinition {
}

interface SelfReference extends ValueReference {
}